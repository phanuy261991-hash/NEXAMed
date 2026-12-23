import { Fragment } from 'react';
import type { DataScope, RolePermissionEntry } from '@nexamed/shared';
import { Combobox } from '../../shared/ui/Combobox';
import { TABLE_FRAME_CLASS, TABLE_HEAD_ROW_CLASS, bodyRowClass } from '../../shared/ui/table-style';
import { groupPermissionsBySection, type ModuleGroup } from './permission-grouping';
import { scopeOptionsFor } from './scope-options';

function ScopeCell({
  entry,
  disabled,
  onChange,
  creatorScopeEnabled,
}: {
  entry: RolePermissionEntry | undefined;
  disabled: boolean;
  onChange: (permissionId: string, scope: DataScope) => void;
  creatorScopeEnabled: boolean;
}) {
  if (!entry) {
    return (
      <span className="text-sm text-slate-300" title="Tính năng này không có quyền loại này trong hệ thống — không phải ô có thể chọn.">
        —
      </span>
    );
  }
  return (
    <div className="w-[116px] flex-shrink-0">
      <Combobox
        dense
        id={`scope-${entry.permissionId}`}
        value={entry.dataScope}
        options={scopeOptionsFor(entry, creatorScopeEnabled)}
        disabled={disabled}
        onChange={(value) => onChange(entry.permissionId, value as DataScope)}
      />
    </div>
  );
}

function ModuleRow({
  group,
  disabled,
  onScopeChange,
  creatorScopeEnabled,
}: {
  group: ModuleGroup;
  disabled: boolean;
  onScopeChange: (permissionId: string, scope: DataScope) => void;
  creatorScopeEnabled: boolean;
}) {
  return (
    <tr className={bodyRowClass({})}>
      <td className="px-4 py-2.5 align-middle font-medium text-slate-900">{group.label}</td>
      <td className="px-1 py-2.5 text-center align-middle">
        <ScopeCell entry={group.read} disabled={disabled} onChange={onScopeChange} creatorScopeEnabled={creatorScopeEnabled} />
      </td>
      <td className="px-1 py-2.5 text-center align-middle">
        <ScopeCell entry={group.create} disabled={disabled} onChange={onScopeChange} creatorScopeEnabled={creatorScopeEnabled} />
      </td>
      <td className="px-1 py-2.5 text-center align-middle">
        <ScopeCell entry={group.update} disabled={disabled} onChange={onScopeChange} creatorScopeEnabled={creatorScopeEnabled} />
      </td>
      <td
        className="px-1 py-2.5 text-center align-middle text-slate-300"
        title="Hệ thống không xoá cứng dữ liệu nghiệp vụ — thao tác gần nghĩa &quot;xoá&quot; (huỷ, gộp, ẩn...) nằm ở cột Đặc quyền mở rộng."
      >
        —
      </td>
      <td className="px-4 py-2.5 align-middle">
        {group.special.length === 0 ? (
          <span className="text-sm text-slate-300" title="Tính năng này không có đặc quyền mở rộng nào.">
            —
          </span>
        ) : (
          <div className="flex flex-col gap-1.5">
            {group.special.map((entry) => (
              <div key={entry.permissionId} className="flex flex-col gap-1 2xl:flex-row 2xl:items-center 2xl:gap-2">
                <span className="text-xs font-medium text-slate-600 2xl:w-52">
                  {entry.description}
                </span>
                <ScopeCell entry={entry} disabled={disabled} onChange={onScopeChange} creatorScopeEnabled={creatorScopeEnabled} />
              </div>
            ))}
          </div>
        )}
      </td>
    </tr>
  );
}

/**
 * Bảng ma trận quyền của MỘT vai trò — bố cục CRUD (Xem/Thêm/Sửa/Xoá/Đặc quyền mở rộng) theo
 * mockup đã duyệt (ADM-07). `table-fixed` bắt buộc — bảng HTML mặc định (`table-layout: auto`)
 * tự nới rộng cột để vừa nội dung, bỏ qua các class `w-*` khai trên `<th>` — đúng cùng bẫy đã ghi
 * ở `.claude/docs/ui-guidelines.md` mục 9c (bảng CSS Grid) nhưng áp dụng cho `<table>` thật: nếu
 * không khoá `table-fixed`, cột "Đặc quyền mở rộng" (nhiều chip) đẩy cả bảng rộng hơn khung nhìn,
 * cắt cụt các cột bên phải mà không có dấu hiệu cuộn rõ ràng — lỗi thật gặp khi kiểm bằng trình
 * duyệt lần đầu.
 *
 * Hàng được nhóm theo `groupPermissionsBySection` (mockup gộp nhiều module liên quan dưới một
 * tiêu đề chung, ví dụ "Lượt khám"/"Sinh hiệu"/"Chẩn đoán" dưới "Tiếp nhận & Lượt khám") — chỉ
 * hiện tiêu đề nhóm khi nhóm có từ 2 module trở lên, tránh lặp lại đúng tên module 2 lần liền
 * nhau (bug thật gặp ở bản đầu, chỉ có 1 module/nhóm).
 */
export function RoleMatrixTable({
  permissions,
  disabled,
  onScopeChange,
  creatorScopeEnabled = false,
}: {
  permissions: readonly RolePermissionEntry[];
  disabled: boolean;
  onScopeChange: (permissionId: string, scope: DataScope) => void;
  /** Công tắc "Chỉ xem chi tiết lịch hẹn do mình tạo" (#323) — BẬT thì quyền lịch hẹn có thêm mức "Do tôi tạo". */
  creatorScopeEnabled?: boolean;
}) {
  const sections = groupPermissionsBySection(permissions);

  return (
    <div className={TABLE_FRAME_CLASS}>
      <div className="scroll-hover overflow-x-auto">
      <table className="w-full table-fixed border-collapse text-sm" aria-label="Ma trận quyền">
        <colgroup>
          <col className="w-[18%]" />
          <col className="w-[124px]" />
          <col className="w-[124px]" />
          <col className="w-[124px]" />
          <col className="w-12" />
          <col />
        </colgroup>
        <thead className="sticky top-0 z-10">
          <tr className={TABLE_HEAD_ROW_CLASS}>
            <th className="px-4 py-2.5 text-left">Tính năng</th>
            <th className="px-1 py-2.5 text-center">Xem</th>
            <th className="px-1 py-2.5 text-center">Thêm</th>
            <th className="px-1 py-2.5 text-center">Sửa</th>
            <th className="px-1 py-2.5 text-center">Xoá</th>
            <th className="px-4 py-2.5 text-left">Đặc quyền mở rộng</th>
          </tr>
        </thead>
        <tbody>
          {sections.map((section, sectionIndex) => (
            <Fragment key={section.sectionLabel ?? `section-${sectionIndex}`}>
              {section.sectionLabel && (
                <tr className="border-b border-slate-200 bg-slate-50">
                  <td colSpan={6} className="px-4 py-1.5 text-[13px] font-semibold text-slate-600">
                    {section.sectionLabel}
                  </td>
                </tr>
              )}
              {section.groups.map((group) => (
                <ModuleRow key={group.module} group={group} disabled={disabled} onScopeChange={onScopeChange} creatorScopeEnabled={creatorScopeEnabled} />
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}