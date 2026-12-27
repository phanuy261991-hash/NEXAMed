import type { MedicationGuide, MedicationGuideConfig, PrintPaperSize } from '@nexamed/shared';
import { resolveApiUrl } from '../../shared/api/client';
import { PrintDocument, type PrintHeadContext } from '../../shared/print/PrintDocument';
import { unitLabel, useUnitNameByCode } from '../drug/useUnitNameByCode';
import { GUIDE_PERIODS, buildGuideText, type GuideAsNeededDrug, type GuideScheduledDrug } from './medication-guide';

/** Bản sao `DEFAULT_MEDICATION_GUIDE_CONFIG` ở `packages/shared` (web không import được giá trị từ shared, #073). */
export const DEFAULT_MEDICATION_GUIDE: MedicationGuideConfig = { showWeight: true, showAdvice: true, showFollowUp: true, showDoctor: true, showDangerSigns: true, dangerSigns: '' };

/** Cỡ chữ viết cho A5; A4 phóng lên khoảng một phần ba cho người lớn tuổi dễ đọc. */
const ZOOM: Partial<Record<PrintPaperSize, number>> = { A5: 1, A4: 1.36 };
/** Từ 4 thuốc thì thu nhẹ để 4 thuốc có tên dài hai dòng vẫn nằm trong một tờ A5. */
const DENSE_FROM_ITEMS = 4;
const DENSE_ZOOM: Partial<Record<PrintPaperSize, number>> = { ...ZOOM, A5: 0.92 };

/**
 * "Phiếu hướng dẫn dùng thuốc" chữ lớn cho người nhà (docs/DECISIONS.md #351): mỗi thuốc một khung bốn buổi, thuốc chỉ dùng khi cần nằm khung riêng.
 * Khổ giấy, lề, đầu trang và các mục tuỳ chọn lấy từ bản mẫu `MEDICATION_GUIDE`. Nhận dữ liệu qua props, dùng chung cho màn khám, quầy phát thuốc và xem trước.
 */
export function MedicationGuideSheet({ guide }: { guide: MedicationGuide }) {
  const unitNameByCode = useUnitNameByCode();
  const text = buildGuideText(guide, (code) => unitLabel(unitNameByCode, code));
  const dense = guide.items.length >= DENSE_FROM_ITEMS;
  return (
    <PrintDocument documentType="MEDICATION_GUIDE" title="Hướng dẫn dùng thuốc" zoomByPaper={dense ? DENSE_ZOOM : ZOOM} fillPage renderHead={(context) => <GuideHead {...context} />}>
      {({ config }) => {
        const options = config.medicationGuide ?? DEFAULT_MEDICATION_GUIDE;
        const dangerSigns = options.showDangerSigns ? options.dangerSigns.trim() : '';
        const advice = options.showAdvice ? guide.advice?.trim() : '';
        return (
          <div className={`flex flex-1 flex-col ${dense ? 'gap-[9px]' : 'gap-[11px]'} text-[15px] leading-[1.45] text-black`}>
            <div className="flex justify-between gap-3">
              <span>
                {text.isChild ? 'Bé' : 'Bệnh nhân'} <span className="font-semibold">{guide.patientFullName}</span>
                {text.ageText && `, ${text.ageText}`}
                {options.showWeight && text.weightText && `, ${text.weightText}`}
              </span>
              <span className="whitespace-nowrap">Ngày {text.dateText}</span>
            </div>

            {text.scheduled.map((drug) => (
              <ScheduledDrug key={drug.id} drug={drug} />
            ))}
            {text.asNeeded.length > 0 && <AsNeededDrugs drugs={text.asNeeded} />}

            {dangerSigns !== '' && (
              <p className="break-inside-avoid whitespace-pre-line">
                <span className="font-semibold">{text.isChild ? 'Đưa bé đi khám ngay khi:' : 'Đi khám ngay khi:'}</span> {dangerSigns}
              </p>
            )}
            {advice && (
              <p className="break-inside-avoid whitespace-pre-line">
                <span className="font-semibold">Lời dặn:</span> {advice}
              </p>
            )}
            {options.showFollowUp && text.followUpText && (
              <p className="break-inside-avoid text-[16px]">
                <span className="font-semibold">Khám lại:</span> {text.followUpText}
              </p>
            )}
            {config.footer.note.trim() !== '' && <p className="break-inside-avoid">{config.footer.note.trim()}</p>}

            <div className="mt-auto flex break-inside-avoid justify-between gap-2.5 border-t border-black pt-[5px] text-[12px] leading-[1.4]">
              <span>Phiếu giúp theo dõi thuốc ở nhà, không thay đơn thuốc.</span>
              {options.showDoctor && guide.doctorName && <span className="whitespace-nowrap">{guide.doctorName}</span>}
            </div>
          </div>
        );
      }}
    </PrintDocument>
  );
}

/** Đầu phiếu: phòng khám bên trái, số điện thoại to bên phải để người nhà gọi khi cần. */
function GuideHead({ clinicHeader, config, title }: PrintHeadContext) {
  const { header } = config;
  return (
    <div className="text-black">
      <div className={`flex items-start justify-between gap-3 pb-1.5 text-[12px] leading-[1.4] ${header.showDivider ? 'border-b-[1.5px] border-black' : ''}`}>
        <div className="flex min-w-0 items-center gap-2.5">
          {header.showLogo && clinicHeader.printLogoUrl && <img src={resolveApiUrl(clinicHeader.printLogoUrl)} alt="" className="h-10 w-auto max-w-[110px] flex-shrink-0 object-contain" />}
          <div className="min-w-0">
            {header.showClinicName && clinicHeader.name && <p className="break-words text-[14px] font-semibold">{clinicHeader.name}</p>}
            {header.showBranchName && clinicHeader.branchName && <p className="break-words font-semibold">{clinicHeader.branchName}</p>}
            {header.showAddress && clinicHeader.address && <p>{clinicHeader.address}</p>}
            {header.showTaxCode && clinicHeader.taxCode && <p>Mã số thuế: {clinicHeader.taxCode}</p>}
          </div>
        </div>
        {header.showPhone && clinicHeader.phone && (
          <div className="flex-shrink-0 text-right">
            <p>Điện thoại</p>
            <p className="whitespace-nowrap text-[16px] font-semibold">{clinicHeader.phone}</p>
          </div>
        )}
      </div>
      <h1 className="mb-1 mt-2.5 text-center text-[21px] font-semibold leading-[1.25]">{title}</h1>
    </div>
  );
}

function ScheduledDrug({ drug }: { drug: GuideScheduledDrug }) {
  return (
    <div className="flex break-inside-avoid flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2.5 text-[16px] font-semibold leading-[1.35]">
        <span>
          {drug.no}. {drug.name}
        </span>
        {drug.days !== null && <span className="whitespace-nowrap">{drug.days} ngày</span>}
      </div>
      {drug.doses && (
        <div className="grid grid-cols-4 divide-x divide-black border border-black text-center">
          {GUIDE_PERIODS.map((period, index) => (
            <div key={period} className="pb-1 pt-[3px]">
              <p className="text-[13px] leading-[1.3]">{period}</p>
              <p className={`text-[20px] leading-[1.25] ${drug.doses![index] ? 'font-semibold' : ''}`}>{drug.doses![index] ?? '–'}</p>
            </div>
          ))}
        </div>
      )}
      {drug.instruction && <p className="whitespace-pre-line leading-[1.4]">{drug.instruction}</p>}
    </div>
  );
}

function AsNeededDrugs({ drugs }: { drugs: GuideAsNeededDrug[] }) {
  return (
    <div className="flex flex-col gap-1.5 border border-black px-2.5 pb-2 pt-[7px]">
      <p className="text-[14px] font-semibold leading-[1.35]">Chỉ dùng khi cần</p>
      {drugs.map((drug) => (
        <div key={drug.id} className="break-inside-avoid">
          <div className="flex items-baseline justify-between gap-2.5 text-[16px] leading-[1.35]">
            <span className="font-semibold">
              {drug.no}. {drug.name}
            </span>
            {drug.dose && (
              <span className="whitespace-nowrap">
                mỗi lần <span className="text-[20px] font-semibold">{drug.dose}</span>
              </span>
            )}
          </div>
          {drug.instruction && <p className="whitespace-pre-line leading-[1.4]">{drug.instruction}</p>}
          {drug.maxDays !== null && <p className="leading-[1.4]">Dùng tối đa {drug.maxDays} ngày.</p>}
        </div>
      ))}
    </div>
  );
}
