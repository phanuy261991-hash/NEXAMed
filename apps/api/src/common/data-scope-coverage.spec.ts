import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ROLE_PERMISSIONS, PERMISSIONS, permissionKey } from '@nexamed/core';
import { supportedDataScopes, type DataScope } from '@nexamed/shared';

/**
 * Chống tái phạm "quyền có trong bảng nhưng không áp thật" (docs/DECISIONS.md #355), quét mã nguồn mọi controller:
 *  1. mọi quyền trong danh mục phải có nơi kiểm;
 *  2. quyền có phạm vi hẹp (cá nhân/khoa) thì MỌI route của nó phải đọc `req.dataScope`, hoặc nằm trong danh sách dưới kèm lý do;
 *  3. ma trận mặc định chỉ dùng mức có tác dụng.
 * Test này chỉ bắt "quên áp"; việc lọc ĐÚNG dữ liệu do test HTTP của từng mô-đun kiểm.
 */

/** Quyền kiểm trong service, không phải quyền chính của route nào. */
const CHECKED_IN_SERVICE = new Set([
  'work_shift_assignment.unlock',
  'supplier_debt.unlock',
  // Quyết định phần hạn chế có nằm trong tiền sử sản phụ khoa trả về không (`PatientObgynHistoryRepository`).
  'restricted_info.read',
  // Route nhận `patient_document.*` hoặc `patient_contract.*`; `PatientDocumentService.resolveAccess` kiểm theo nhóm của từng tệp.
  'patient_contract.read',
  'patient_contract.upload',
  'patient_contract.delete',
]);

/** `<tệp>.<hàm>` → lý do route không cần áp phạm vi. */
const SCOPE_NOT_NEEDED: Record<string, string> = {
  'appointment.listDoctors': 'Danh sách bác sĩ để chọn, không phải lịch hẹn.',
  'appointment.getScheduleConfig': 'Cấu hình giờ làm việc.',
  'appointment.getDoctorWorkShifts': 'Ca làm việc để vẽ lưới lịch, không có thông tin người bệnh.',
  'appointment.lookupByPhone': 'Gợi ý tên theo số điện thoại gõ đủ; người bệnh dùng chung cả công ty.',
  'vaccine-pack-appointment.listDoses': 'Mũi trong gói của một người bệnh, để đặt lịch.',
  'cashier-shift.current': 'Luôn là ca của chính người gọi.',
  'cashier-shift.open': 'Luôn mở ca cho chính người gọi.',
  'doctor-availability.getTodayBoard': 'Bảng bác sĩ đang làm việc, để điều phối.',
  'doctor-availability.getMyClosingState': 'Luôn là của chính người gọi.',
  'reception.doctorUnseenResults': 'Luôn là kết quả chờ xem của chính bác sĩ gọi.',
  'work-schedule-submission.submit': 'Luôn gửi bảng ca của chính người gọi.',
  'encounter.getPatientVitalTrend': 'Diễn biến theo người bệnh, gồm mọi lượt (ENC-01).',
  'encounter.recordPatientProgressPrint': 'Ghi nhật ký in diễn biến theo người bệnh.',
  'antenatal-schedule.mark': 'Mốc thuộc hồ sơ thai kỳ dùng chung, bác sĩ nào cũng sửa được như care_episode.manage; không gắn lượt khám.',
  'growth.getPatientGrowth': 'Biểu đồ tăng trưởng theo người bệnh, gồm mọi lượt.',
  'growth.previewGrowth': 'Tính thử từ số đang nhập.',
  'growth.getReferenceCurve': 'Đường chuẩn WHO.',
  'vaccine-plan.availabilityForOrder': 'Tồn vắc-xin để chọn, không gắn lượt khám.',
  'vaccination-watch.getWatch': 'Khoa chỉ giới hạn kho lấy vắc-xin; theo dõi sau tiêm theo phòng của chi nhánh.',
  'vaccination-watch.complete': 'Như trên.',
  'warehouse.transferDestinations': 'Danh sách kho đích để chọn.',
  'purchase-order.pendingCounts': 'Số đơn chờ duyệt, khớp danh sách chờ duyệt vốn không lọc theo khoa.',
  'purchase-order.options': 'Cờ cấu hình.',
  'service-consumption.getNorm': 'Định mức là danh mục chung.',
  'stock-balance.list': 'Tồn của chi nhánh, bác sĩ và điều dưỡng cần khi kê đơn; khoa chỉ giới hạn phiếu nhập.',
  'stock-balance.exportBalances': 'Như stock-balance.list.',
  'stock-balance.getOnHandSummary': 'Như stock-balance.list.',
  'stock-balance.getForDrug': 'Như stock-balance.list.',
  'stock-balance.listExpiryWarnings': 'Như stock-balance.list.',
  'stock-ledger.getLedger': 'Như stock-balance.list.',
  'stock-issue.dispenseStatus': 'Xem trước tồn khi phát thuốc; chốt không lọc ở đợt phân quyền kho.',
  'stock-issue.dispenseQueue': 'Đơn đã ký chưa gắn kho nào; chốt không lọc ở đợt phân quyền kho.',
  'stock-issue.medicationGuide': 'Phiếu hướng dẫn theo đơn, không gắn kho.',
};

const SRC = join(__dirname, '..');

function controllerFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return controllerFiles(path);
    return entry.name.endsWith('.controller.ts') ? [path] : [];
  });
}

interface Route {
  id: string;
  permission: string;
  readsScope: boolean;
}

function routesOf(path: string): Route[] {
  const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
  const file = relative(SRC, path).split(/[\\/]/).pop()!.replace('.controller.ts', '');
  // Hàm phụ nhận `req` và đọc dataScope: `function f(req)`, `const f = (req) =>`, `private ctx(req)`.
  const helpers: string[] = [];
  const routes: Route[] = [];
  const methods: ts.MethodDeclaration[] = [];
  const visit = (node: ts.Node): void => {
    const isRoute = ts.isMethodDeclaration(node) && (ts.getDecorators(node) ?? []).some((d) => d.getText().startsWith('@RequirePermission('));
    if (isRoute) methods.push(node as ts.MethodDeclaration);
    else if ((ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) && node.name && node.getText().includes('.dataScope')) helpers.push(node.name.getText());
    else if (ts.isVariableDeclaration(node) && node.initializer && ts.isArrowFunction(node.initializer) && node.getText().includes('.dataScope')) helpers.push(node.name.getText());
    ts.forEachChild(node, visit);
  };
  visit(source);
  for (const method of methods) {
    const decorator = (ts.getDecorators(method) ?? []).find((d) => d.getText().startsWith('@RequirePermission('))!;
    const [module, action] = (decorator.expression as ts.CallExpression).arguments;
    const body = method.body?.getText() ?? '';
    routes.push({
      id: `${file}.${method.name.getText()}`,
      permission: `${(module as ts.StringLiteral).text}.${(action as ts.StringLiteral).text}`,
      readsScope: body.includes('.dataScope') || helpers.some((h) => new RegExp(`\\b${h}\\([^)]*\\breq\\b`).test(body)),
    });
  }
  return routes;
}

describe('Phạm vi quyền áp đủ ở mọi route (#355)', () => {
  const routes = controllerFiles(SRC).flatMap(routesOf);
  const hasNarrowScope = (key: string) => supportedDataScopes(key).length > 2;

  it('quét được đủ route (tránh xanh giả)', () => {
    expect(routes.length).toBeGreaterThan(600);
  });

  it('mọi quyền trong danh mục đều có nơi kiểm', () => {
    const used = new Set(routes.map((r) => r.permission));
    expect(PERMISSIONS.map((p) => permissionKey(p)).filter((k) => !used.has(k) && !CHECKED_IN_SERVICE.has(k))).toEqual([]);
  });

  it('quyền có phạm vi hẹp → mọi route đều đọc phạm vi, hoặc có lý do miễn', () => {
    expect(routes.filter((r) => hasNarrowScope(r.permission) && !r.readsScope && !(r.id in SCOPE_NOT_NEEDED)).map((r) => `${r.id} [${r.permission}]`)).toEqual([]);
  });

  it('danh sách miễn không có dòng thừa', () => {
    const needed = new Set(routes.filter((r) => hasNarrowScope(r.permission) && !r.readsScope).map((r) => r.id));
    expect(Object.keys(SCOPE_NOT_NEEDED).filter((id) => !needed.has(id))).toEqual([]);
  });

  it('ma trận mặc định chỉ dùng phạm vi có tác dụng', () => {
    const invalid = Object.entries(DEFAULT_ROLE_PERMISSIONS).flatMap(([role, matrix]) =>
      (Object.entries(matrix) as [string, DataScope][]).filter(([key, scope]) => !supportedDataScopes(key).includes(scope)).map(([key, scope]) => `${role}: ${key}=${scope}`),
    );
    expect(invalid).toEqual([]);
  });
});
