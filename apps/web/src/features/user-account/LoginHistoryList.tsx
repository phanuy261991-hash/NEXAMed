import type { LoginHistoryItem } from '@nexamed/shared';
import { splitDateTimeVn } from '../../shared/format/time';
import { TABLE_FRAME_CLASS, TABLE_HEAD_ROW_CLASS, bodyCellClass, bodyRowClass, headCellClass } from '../../shared/ui/table-style';
import { describeIp, LOGIN_RESULT_LABELS, LOGIN_RESULT_TONE, LOGIN_TONE_CLASSES } from './login-history-model';

function IpText({ ip }: { ip: string | null }) {
  const { text, known } = describeIp(ip);
  return <span className={`tabular-nums ${known ? 'text-slate-900' : 'text-slate-500'}`}>{text}</span>;
}

/**
 * Danh sách lần đăng nhập (docs/DECISIONS.md #306 bổ sung, mockup chốt 27/11/2026): bảng từ khổ `sm` trở lên, danh sách hai dòng trên điện thoại. Viền trái theo kết quả
 * (xanh thành công, đỏ sai mật khẩu, vàng khoá/mở khoá). Dùng chung cho tab ở Sửa tài khoản và khung "Đăng nhập gần đây" của chính mình.
 */
export function LoginHistoryList({ items, label }: { items: LoginHistoryItem[]; label: string }) {
  return (
    <>
      <div className={`hidden sm:block ${TABLE_FRAME_CLASS}`}>
        <div className="scroll-hover overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse text-sm" aria-label={label}>
          <thead>
            <tr className={TABLE_HEAD_ROW_CLASS}>
              <th className={headCellClass('center', 'w-36')}>Thời điểm</th>
              <th className={headCellClass('left', 'w-52')}>Kết quả</th>
              <th className={headCellClass('left', 'w-44')}>Địa chỉ máy</th>
              <th className={headCellClass('left')}>Trình duyệt</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const tone = LOGIN_TONE_CLASSES[LOGIN_RESULT_TONE[item.result]];
              const when = splitDateTimeVn(item.occurredAt);
              return (
                <tr key={item.id} className={bodyRowClass({})}>
                  <td className={bodyCellClass('center', `border-l-4 ${tone.border}`)}>
                    <span className="block font-semibold tabular-nums text-slate-900">{when.time}</span>
                    <span className="block text-[13px] tabular-nums text-slate-600">{when.date}</span>
                  </td>
                  <td className={bodyCellClass('left', `font-semibold ${tone.text}`)}>{LOGIN_RESULT_LABELS[item.result]}</td>
                  <td className={bodyCellClass('left')}>
                    <IpText ip={item.ip} />
                  </td>
                  <td className={bodyCellClass('left', 'font-medium text-slate-900')}>{item.browser ?? '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>

      <ul className="rounded-md border border-slate-200 sm:hidden" aria-label={label}>
        {items.map((item) => {
          const tone = LOGIN_TONE_CLASSES[LOGIN_RESULT_TONE[item.result]];
          const when = splitDateTimeVn(item.occurredAt);
          return (
            <li key={item.id} className={`border-b border-l-4 border-slate-200 px-3 py-2.5 last:border-b-0 ${tone.border}`}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold tabular-nums text-slate-900">
                  {when.time.slice(0, 5)} {when.date.slice(0, 5)}
                </span>
                <span className={`text-sm font-semibold ${tone.text}`}>{LOGIN_RESULT_LABELS[item.result]}</span>
              </div>
              <div className="text-[12.5px] text-slate-500">
                <IpText ip={item.ip} />
                {item.browser ? ` · ${item.browser}` : ''}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
