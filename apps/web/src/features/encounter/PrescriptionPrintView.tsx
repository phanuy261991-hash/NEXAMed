import { Fragment, useMemo } from 'react';
import type { PrescriptionDocument, PrescriptionItem, PrescriptionPrintInfo, PrintTemplateConfig } from '@nexamed/shared';
import { formatPrintDate } from '../../shared/format/print-date';
import { Code128Barcode } from '../../shared/print/Code128Barcode';
import { PrintDocument } from '../../shared/print/PrintDocument';
import { PrintStack } from '../../shared/print/PrintPortal';
import { quantityInWords } from '../../shared/format/vietnamese-number-words';
import { padSmallQuantity } from '../../shared/format/pad-small-quantity';
import { pregnancyPrintText } from '../care-episode/pregnancy-view';
import { useAllWardsQuery, useProvincesQuery } from '../geo/geo.queries';
import { formatAddressLine, residenceTypeLabel } from '../patient/patient-form.utils';
import { formatDurationPreview, formatPatientDosePreview } from './prescription-dose-preview';
import { formatDobDisplay } from '../../shared/format/date';
import { CONTROLLED_COPY_LABELS, courseQuantityText, coursePickupAdvice, isControlledKind, narcoticItemCount, type NarcoticCourse } from './narcotic-prescription';
import { formatDrugUsage } from './prescription-usage';
import { ALL_ON_PRESCRIPTION_INFO, resolvePrescriptionPrintFields, type PrintField } from './prescription-print-fields';
import { formatInsurancePrintValue } from '../insurance-card/insurance-print';
import { useUnitNameByCode, unitLabel } from '../drug/useUnitNameByCode';

interface PrescriptionPrintBodyProps {
  doctorName: string;
  patientFullName: string;
  patientDob: string;
  patientGender: string;
  /** Chẩn đoán của lượt khám (ví dụ "Viêm họng cấp (J02.9) / Sốt (R50.9)"); rỗng thì không in dòng này. */
  diagnosisLabel?: string;
  items: PrescriptionItem[];
  signedAt: string;
  /** Lời dặn bác sĩ của lượt khám (docs/DECISIONS.md #222) — rỗng thì không in. */
  advice?: string;
  /** "Thứ Năm, 15/10/2026" — chỉ có khi bác sĩ chọn hướng "Hẹn tái khám"; rỗng thì không in. */
  followUpLabel?: string;
  /** Mã đơn của phòng khám — in ở góc phải khi đơn không có mã đơn thuốc chuẩn. */
  prescriptionNo?: string | null;
  /** Thông tin bệnh nhân (mã BN, số giấy tờ, nơi cư trú, SĐT, cân nặng, người đưa trẻ) — lấy khi bấm In; `null`/bỏ trống = chưa nạp. */
  printInfo?: PrescriptionPrintInfo | null;
  /** Các đợt của đơn “N”; rỗng (đơn ký trước khi có chức năng này) thì in dòng chấm để viết tay. */
  narcoticCourses?: readonly NarcoticCourse[];
}

/** Dòng chấm để viết tay (đơn "N"/"H", cân nặng chưa đo...). */
function Dots({ className = 'min-w-[7rem]' }: { className?: string }) {
  return <span className={`inline-block h-[1em] border-b border-dotted border-slate-700 align-baseline ${className}`} aria-hidden="true" />;
}

/** Liều dùng: chỉ xuống dòng giữa các buổi, không tách "Sáng 1" khỏi "viên". */
function DoseText({ text }: { text: string }) {
  const parts = text.split(', ');
  return (
    <strong>
      {parts.map((part, i) => (
        <Fragment key={part}>
          <span className="whitespace-nowrap">{i < parts.length - 1 ? `${part},` : part}</span>{' '}
        </Fragment>
      ))}
    </strong>
  );
}

/** Giá trị của một ô: có chữ thì in đậm, chưa có thì dòng chấm. */
function FieldValue({ field }: { field: PrintField }) {
  return field.mode === 'value' ? <strong>{field.value}</strong> : <Dots />;
}

/**
 * Tiêu đề từng loại đơn (docs/DECISIONS.md #242). C/N/H đúng tên mẫu của Thông tư 26/2025/TT-BYT (Phụ lục I–III): "ĐƠN THUỐC", "ĐƠN THUỐC “N”", "ĐƠN THUỐC “H”" — dấu ngoặc kép CONG,
 * chữ in hoa do khung in tự viết hoa tiêu đề. Y (thuốc cổ truyền): chủ dự án chốt (20/10/2026) chỉ dùng "Đơn thuốc", như đơn C — không đặt tên mẫu riêng.
 */
const KIND_TITLE: Record<PrescriptionDocument['kind'], string> = {
  C: 'Đơn thuốc',
  N: 'Đơn thuốc “N”',
  H: 'Đơn thuốc “H”',
  Y: 'Đơn thuốc',
};

/**
 * Bản in đơn thuốc (PRE-04) — khung/đầu trang/chữ ký/khổ giấy do `PrintDocument` lo theo bản mẫu `PRESCRIPTION`
 * ("Quản lý mẫu in", docs/DECISIONS.md #211), file này chỉ giữ phần THÂN (thông tin bệnh nhân + bảng thuốc). Nhận dữ
 * liệu qua props, không tự gọi API nghiệp vụ.
 *
 * Đơn ký ở chế độ "Chuẩn Bộ Y tế" (#242) có `documents`: MỖI ĐƠN PHÁP LÝ MỘT TỜ (ngắt trang giữa các tờ), tiêu đề theo loại, mã đơn ở góc phải đầu trang, mã vạch
 * Code 128 của mã đơn ở cuối thân (nhà thuốc quét để tra đơn). `printDocumentId` chọn in MỘT tờ; bỏ trống = in tất cả. Không có `documents` (đơn cũ hoặc chế độ tắt) = in như trước.
 */
export function PrescriptionPrintView({
  documents,
  printDocumentId,
  ...body
}: PrescriptionPrintBodyProps & {
  documents?: PrescriptionDocument[];
  printDocumentId?: string | null;
}) {
  if (!documents || documents.length === 0) {
    return <PrescriptionSheet {...body} />;
  }
  const shown = printDocumentId ? documents.filter((d) => d.id === printDocumentId) : documents;
  return (
    <PrintStack>
      {shown.map((doc) => (
        <PrescriptionSheet
          key={doc.id}
          {...body}
          items={body.items.filter((i) => doc.itemIds.includes(i.id))}
          document={doc}
          pageLabel={documents.length > 1 ? `Tờ ${documents.findIndex((d) => d.id === doc.id) + 1}/${documents.length}` : undefined}
        />
      ))}
    </PrintStack>
  );
}

function PrescriptionSheet({
  doctorName,
  patientFullName,
  patientDob,
  patientGender,
  diagnosisLabel,
  items,
  signedAt,
  advice,
  followUpLabel,
  prescriptionNo,
  printInfo = null,
  narcoticCourses = [],
  document,
  pageLabel,
}: PrescriptionPrintBodyProps & { document?: PrescriptionDocument; pageLabel?: string }) {
  const unitNameByCode = useUnitNameByCode();
  const provincesQuery = useProvincesQuery();
  const wardsQuery = useAllWardsQuery();
  const provinceNameByCode = useMemo(() => Object.fromEntries((provincesQuery.data?.items ?? []).map((p) => [p.code, p.name])), [provincesQuery.data]);
  const wardNameByCode = useMemo(() => Object.fromEntries((wardsQuery.data?.items ?? []).map((w) => [w.code, w.name])), [wardsQuery.data]);
  const addressLine = formatAddressLine(printInfo?.address ?? null, provinceNameByCode, wardNameByCode);
  const courses = document?.kind === 'N' ? narcoticCourses : [];
  const pickupAdvice = coursePickupAdvice(courses.length);
  const orderCode = document?.nationalCode ?? prescriptionNo ?? null;
  const fieldsOf = (config: PrintTemplateConfig) => resolvePrescriptionPrintFields({ config: config.prescriptionInfo ?? ALL_ON_PRESCRIPTION_INFO, kind: document?.kind ?? null, printInfo, addressLine });
  return (
    <PrintDocument
      documentType="PRESCRIPTION"
      title={document ? KIND_TITLE[document.kind] : 'Đơn thuốc'}
      // Đơn "N"/"H" có tên mẫu bắt buộc (Thông tư 26/2025) — bản mẫu in không được đổi thành "Toa thuốc"...
      fixedTitle={document?.kind === 'N' || document?.kind === 'H'}
      copyLabels={document && isControlledKind(document.kind) ? CONTROLLED_COPY_LABELS : undefined}
      signatureDateText={formatPrintDate(signedAt)}
      signatures={[{ label: 'Bác sỹ khám bệnh', name: doctorName, hintWithName: true }]}
      headerAside={
        orderCode ? (
          <>
            <p>Mã đơn thuốc</p>
            <p className="font-semibold">{orderCode}</p>
            {pageLabel && <p className="text-xs">{pageLabel}</p>}
          </>
        ) : undefined
      }
      afterSignature={({ config }) => {
        const fields = fieldsOf(config);
        return (
          <>
            <div className="mt-4 break-inside-avoid border-t border-slate-400 pt-2">
              <p>- Khám bệnh lại xin mang theo đơn này.</p>
              <p>
                - Số điện thoại liên hệ: <FieldValue field={fields.phone} />
              </p>
              {fields.escort && (
                <p>
                  - Họ và tên người đưa trẻ đến khám bệnh, chữa bệnh:{' '}
                  {fields.escort.name ? (
                    <strong>
                      {fields.escort.name}
                      {fields.escort.relationship ? ` (${fields.escort.relationship})` : ''}
                    </strong>
                  ) : (
                    <Dots className="min-w-[10rem]" />
                  )}
                </p>
              )}
              {fields.receiver && (
                <p>
                  - Số định danh cá nhân, căn cước hoặc hộ chiếu của người nhận thuốc: <Dots className="min-w-[8rem]" />
                </p>
              )}
            </div>
            {document && (
              <div className="mt-3 flex flex-col items-center break-inside-avoid">
                <Code128Barcode value={document.nationalCode} className="h-10 w-64 text-black" title={`Mã vạch ${document.nationalCode}`} />
                <p className="mt-1 text-xs tracking-widest">{document.nationalCode}</p>
              </div>
            )}
          </>
        );
      }}
    >
      {({ config, compact }) => {
        const fields = fieldsOf(config);
        // Dòng "Mã số BHYT" (S2-04, #243) — chỉ khi ô tích của bản mẫu BẬT; `printInfo.insurance` đã là null khi công tắc "Áp dụng BHYT" tắt.
        const insuranceLine = config.insurance?.show ? formatInsurancePrintValue(printInfo?.insurance, config.insurance.whenSelfPay) : null;
        const insuranceValue = insuranceLine && (printInfo?.insurance?.cardNo ?? insuranceLine);
        return (
      <>
      <div className="mt-4 space-y-1">
        <div className="flex flex-wrap justify-between gap-x-6">
          <p>
            Họ tên: <strong>{patientFullName}</strong>
          </p>
          {fields.patientCode.mode === 'value' && (
            <p>
              Mã bệnh nhân: <strong>{fields.patientCode.value}</strong>
            </p>
          )}
        </div>
        {fields.nationalId.mode === 'value' && (
          <p>
            Số định danh cá nhân: <strong>{fields.nationalId.value}</strong>
          </p>
        )}
        <div className="flex flex-wrap gap-x-10">
          <p>
            Ngày sinh:{' '}
            <strong>
              {patientDob}
              {fields.ageText ? ` (${fields.ageText})` : ''}
            </strong>
          </p>
          {fields.weight.mode !== 'hidden' && (
            <p>
              Cân nặng: <FieldValue field={fields.weight} />
            </p>
          )}
          <p>
            Giới tính: <strong>{patientGender}</strong>
          </p>
        </div>
        {insuranceValue && (
          <p>
            Mã số BHYT: <strong>{insuranceValue}</strong>
          </p>
        )}
        <p>
          {printInfo?.address?.residenceType ? residenceTypeLabel(printInfo.address) : 'Nơi cư trú'}: <FieldValue field={fields.address} />
        </p>
        {diagnosisLabel && (
          <p>
            Chẩn đoán: <strong>{diagnosisLabel}</strong>
          </p>
        )}
        {printInfo?.pregnancy && (
          <p>
            Tuổi thai: <strong>{pregnancyPrintText(printInfo.pregnancy)}</strong>
          </p>
        )}
        {fields.course &&
          courses.map((c) => (
            <p key={c.no}>
              Đợt {c.no}: Từ ngày <strong>{formatDobDisplay(c.from)}</strong> đến hết ngày <strong>{formatDobDisplay(c.to)}</strong> · {courseQuantityText(c, items, (code) => unitLabel(unitNameByCode, code), narcoticItemCount(courses))}
            </p>
          ))}
        {fields.course && courses.length === 0 && (
          <p>
            Đợt <Dots className="min-w-[2.5rem]" /> (từ ngày <Dots className="min-w-[4rem]" /> đến hết ngày <Dots className="min-w-[4rem]" />)
          </p>
        )}
      </div>

      <table className="mt-6 w-full border-collapse">
        <thead>
          <tr className="border-b-2 border-slate-800 text-left">
            <th className="w-8 py-1.5">#</th>
            <th className="py-1.5">Tên thuốc</th>
            {!compact && <th className="py-1.5">Liều dùng</th>}
            <th className="w-16 py-1.5 text-center">Số ngày</th>
            <th className="w-20 py-1.5 text-center">SL</th>
          </tr>
        </thead>
        {/* Mỗi thuốc một <tbody>: dòng tên + liều, dòng hướng dẫn nằm ngang bên dưới; các dòng không bị tách sang hai trang. Giấy cuộn K80 quá hẹp nên liều dùng xuống dòng riêng.  */}
        {items.map((item, i) => {
          const unitName = item.unitCode ? unitLabel(unitNameByCode, item.unitCode) : '';
          const dose = <DoseText text={formatPatientDosePreview({ ...item, unitName })} />;
          const usage = formatDrugUsage(item);
          return (
            <tbody key={item.id} className="break-inside-avoid border-b border-slate-300 align-top">
              <tr>
                <td className="pt-1.5">{i + 1}</td>
                <td className="pr-3 pt-1.5 font-semibold">{item.printName}</td>
                {!compact && <td className="pr-2 pt-1.5">{dose}</td>}
                <td className="pt-1.5 text-center">{formatDurationPreview(item)}</td>
                <td className="pt-1.5 text-center">
                  {padSmallQuantity(item.quantity)} {unitName}
                  {/* Thuốc gây nghiện phải viết số lượng bằng chữ, chữ đầu viết hoa (Thông tư 26/2025/TT-BYT, Điều 6). */}
                  {fields.quantityInWords && <div className="text-xs italic">{quantityInWords(item.quantity, unitName)}</div>}
                </td>
              </tr>
              <tr>
                <td />
                <td colSpan={compact ? 3 : 4} className="pb-1.5">
                  {compact && <p>Liều dùng: {dose}</p>}
                  {usage && <p>Hướng dẫn: {usage}</p>}
                </td>
              </tr>
            </tbody>
          );
        })}
      </table>

      {(advice?.trim() || pickupAdvice || followUpLabel || fields.purchaseWithinDays !== null) && (
        <div className="mt-5 space-y-1">
          {advice?.trim() && (
            <p className="whitespace-pre-line">
              Lời dặn: <strong>{advice.trim()}</strong>
            </p>
          )}
          {pickupAdvice && (
            <p>
              {advice?.trim() ? '' : 'Lời dặn: '}
              <strong>{pickupAdvice}</strong>
            </p>
          )}
          {followUpLabel && (
            <p>
              Hẹn tái khám: <strong>{followUpLabel}</strong>
            </p>
          )}
          {fields.purchaseWithinDays !== null && <p>Nên mua thuốc trong {padSmallQuantity(fields.purchaseWithinDays)} ngày kể từ ngày kê đơn.</p>}
        </div>
      )}

      </>
        );
      }}
    </PrintDocument>
  );
}
