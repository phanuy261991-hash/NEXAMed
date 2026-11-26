import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, CloudSun, Lock, LockKey, MoonStars, Sun, SunHorizon, Warning, WifiSlash } from '@phosphor-icons/react';
import { useAppConfig } from '../../app/AppConfigProvider';
import { getVietnamDayPeriod, getVietnamGreeting, type DayPeriod } from '../../shared/format/greeting';
import type { CurrentUser } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { WEB_BUILD_ID, WEB_VERSION, formatDisplayVersion } from '../../shared/version/app-version';
import { login, logout } from './auth.api';
import { clearSessionExpiredNotice, peekSessionExpiredNotice } from './session-expired-notice';
import { useAuthStore } from './auth.store';
import { LoginBackdrop } from './LoginBackdrop';
import { LoginPasswordField, LoginUsernameField } from './LoginFields';
import { LoginSetPasswordForm } from './LoginSetPasswordForm';
import { classifyLoginError, formatCountdown, secondsRemaining, type LoginFailure } from './login-error';

/**
 * Màn đăng nhập — thiết kế lại theo mockup đã duyệt 16/10/2026: màn hình lớn là một CỬA SỔ chia đôi (panel thương hiệu teal nhạt + form) nổi giữa nền biểu tượng y khoa lơ lửng;
 * điện thoại là màn đầy đủ không nền, header gọn chỉ logo + tên + "Phần mềm quản lý phòng khám". Khung lỗi theo `.claude/docs/ui-guidelines.md` mục 4.3 (inline, viền màu). Khoá tạm có đếm lùi
 * (docs/DECISIONS.md #239). Chưa làm: ảnh nền do phòng khám tự tải lên (mockup câu 7, làm sau).
 */
/** Biểu tượng theo buổi: bình minh (sáng), mặt trời (trưa), mây nắng (chiều), trăng sao (tối). */
function GreetingIcon({ period }: { period: DayPeriod }) {
  const props = { size: 24, weight: 'fill' as const };
  if (period === 'morning') return <SunHorizon {...props} />;
  if (period === 'noon') return <Sun {...props} />;
  if (period === 'afternoon') return <CloudSun {...props} />;
  return <MoonStars {...props} />;
}

const JOURNEY: ReadonlyArray<{ title: string; hint: string }> = [
  { title: 'Đặt lịch', hint: 'Lịch hẹn theo bác sĩ, không trùng giờ' },
  { title: 'Tiếp nhận', hint: 'Hàng đợi khám và sinh hiệu' },
  { title: 'Khám bệnh', hint: 'Hồ sơ bệnh án, chẩn đoán theo ICD-10' },
  { title: 'Kê đơn', hint: 'Đơn thuốc, in đơn ngay tại phòng khám' },
  { title: 'Thu ngân', hint: 'Phiếu thu, tổng kết cuối ngày' },
];

const ALERT_TONE = {
  rose: 'border-rose-300 bg-rose-50 text-rose-700',
  amber: 'border-amber-300 bg-amber-50 text-amber-800',
} as const;

function AlertBox({ tone, icon, children }: { tone: keyof typeof ALERT_TONE; icon: ReactNode; children: ReactNode }) {
  return (
    <div role="alert" className={`mb-4 flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm font-semibold leading-snug ${ALERT_TONE[tone]}`}>
      <span className="mt-0.5 flex-shrink-0">{icon}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function LoginPage() {
  const config = useAppConfig();
  const company = config.company;
  const suspended = company?.suspended === true;
  const setSession = useAuthStore((s) => s.setSession);
  const clearSession = useAuthStore((s) => s.clear);
  const navigate = useNavigate();
  // Đăng nhập bằng mật khẩu tạm (#305): thẻ chuyển sang bước đặt mật khẩu mới ngay tại đây. Mật khẩu tạm chỉ giữ trong bộ nhớ của màn này.
  const [mustSetPassword, setMustSetPassword] = useState<{ user: CurrentUser; accessToken: string; currentPassword: string } | null>(null);

  // Câu chào đổi theo khung giờ (giờ Việt Nam), cập nhật mỗi phút để trang mở lâu vẫn chào đúng buổi.
  const [greeting, setGreeting] = useState(() => ({ text: getVietnamGreeting(), period: getVietnamDayPeriod() }));
  useEffect(() => {
    const id = window.setInterval(() => setGreeting({ text: getVietnamGreeting(), period: getVietnamDayPeriod() }), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<LoginFailure | null>(null);
  const [emptyHint, setEmptyHint] = useState(false);
  // Vừa bị đưa về đây vì hết phiên (docs/DECISIONS.md #255): đọc cờ MỘT lần lúc mở màn đăng nhập.
  const [sessionExpired] = useState(() => peekSessionExpiredNotice());
  useEffect(() => clearSessionExpiredNotice(), []);
  const [now, setNow] = useState(() => new Date());
  const usernameRef = useRef<HTMLInputElement>(null);

  // Keyboard-first: lễ tân gõ ngay khi mở trang. Điện thoại không tự focus để bàn phím không bật che mất màn hình.
  useEffect(() => {
    if (window.matchMedia('(min-width: 900px) and (min-height: 560px)').matches) usernameRef.current?.focus();
  }, []);

  // Đếm lùi khoá tạm: tick mỗi giây chỉ khi đang khoá. Mốc kết thúc tính từ số giây TƯƠNG ĐỐI máy chủ trả (không phụ thuộc lệch đồng hồ).
  const lockEndsAt = failure?.kind === 'locked' ? failure.endsAt : null;
  useEffect(() => {
    if (!lockEndsAt) return;
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [lockEndsAt]);
  const lockRemaining = lockEndsAt ? secondsRemaining(lockEndsAt, now) : 0;
  const locked = failure?.kind === 'locked' && lockRemaining > 0;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || suspended || submitting) return;
    if (username.trim() === '' || password === '') {
      setEmptyHint(true);
      setFailure(null);
      return;
    }
    setEmptyHint(false);
    setSubmitting(true);
    setFailure(null);
    try {
      const result = await login(config.tenantId, username, password);
      setSession(result.accessToken, result.user);
      if (result.user.mustChangePassword) {
        setMustSetPassword({ user: result.user, accessToken: result.accessToken, currentPassword: password });
        return;
      }
      navigate('/', { replace: true });
    } catch (err) {
      setFailure(classifyLoginError(err));
    } finally {
      setSubmitting(false);
    }
  }

  function renderFailure() {
    if (emptyHint) {
      return (
        <AlertBox tone="amber" icon={<Warning size={18} weight="bold" aria-hidden="true" />}>
          Nhập tên đăng nhập và mật khẩu.
        </AlertBox>
      );
    }
    if (!failure) {
      return sessionExpired ? (
        <AlertBox tone="amber" icon={<Lock size={18} weight="bold" aria-hidden="true" />}>
          Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.
        </AlertBox>
      ) : null;
    }
    switch (failure.kind) {
      case 'locked':
        return lockRemaining > 0 ? (
          <AlertBox tone="amber" icon={<Lock size={18} weight="bold" aria-hidden="true" />}>
            {/* Đọc cho trình đọc màn hình MỘT lần (số phút cố định), đồng hồ chạy bị ẩn để không đọc lại mỗi giây. */}
            <span className="sr-only">Tài khoản bị khoá tạm thời, thử lại sau {failure.minutes} phút.</span>
            <span aria-hidden="true">
              Tài khoản bị khoá. <span className="whitespace-nowrap">Thử lại sau <span className="font-semibold tabular-nums">{formatCountdown(lockRemaining)}</span></span>
            </span>
          </AlertBox>
        ) : (
          <AlertBox tone="amber" icon={<Lock size={18} weight="bold" aria-hidden="true" />}>
            Đã hết thời gian khoá. Bạn có thể đăng nhập lại.
          </AlertBox>
        );
      case 'permanent':
        return (
          <AlertBox tone="rose" icon={<LockKey size={18} weight="bold" aria-hidden="true" />}>
            {failure.message}
          </AlertBox>
        );
      case 'network':
        return (
          <AlertBox tone="rose" icon={<WifiSlash size={18} weight="bold" aria-hidden="true" />}>
            {failure.message}
            <div className="mt-2">
              <Button type="submit" variant="dangerGhost" className="!px-3 !py-1 text-[13px]" loading={submitting}>
                Thử lại
              </Button>
            </div>
          </AlertBox>
        );
      case 'rate':
      case 'suspended':
        return (
          <AlertBox tone="amber" icon={<Warning size={18} weight="bold" aria-hidden="true" />}>
            {failure.message}
          </AlertBox>
        );
      default:
        return (
          <AlertBox tone="rose" icon={<Warning size={18} weight="bold" aria-hidden="true" />}>
            {failure.message}
          </AlertBox>
        );
    }
  }

  const version = `NEXAMed ${formatDisplayVersion(WEB_VERSION, WEB_BUILD_ID)}`;

  /** "Đăng nhập bằng tài khoản khác" ở bước đặt mật khẩu: đăng xuất phiên vừa mở rồi về bước 1 với ô mật khẩu trống. */
  function switchAccount() {
    void logout().catch(() => undefined);
    clearSession();
    setMustSetPassword(null);
    setPassword('');
    setFailure(null);
  }

  return (
    <div className="relative flex min-h-dvh justify-center bg-white min-[480px]:bg-slate-100 desktop:items-center desktop:p-10 [@media(max-height:720px)]:desktop:p-4">
      <LoginBackdrop />

      <div className="relative z-10 grid w-full max-w-[480px] grid-rows-[auto_1fr] bg-white [--login-w:1000px] [--login-h:600px] min-[1920px]:[--login-w:1120px] min-[1920px]:[--login-h:660px] min-[2560px]:[--login-w:1280px] min-[2560px]:[--login-h:720px] desktop:min-h-[var(--login-h)] desktop:max-w-[var(--login-w)] desktop:grid-cols-[minmax(340px,42%)_1fr] desktop:grid-rows-1 desktop:overflow-hidden desktop:rounded-xl desktop:shadow-xl">
        {/* Panel thương hiệu: điện thoại = header gọn (logo + tên + một dòng mô tả); màn lớn = logo, câu giới thiệu, hành trình 5 bước. */}
        <aside className="grid grid-cols-[auto_1fr] items-center gap-x-3 bg-brand-teal-tint px-6 py-[18px] desktop:flex desktop:flex-col desktop:items-stretch desktop:gap-8 desktop:px-10 desktop:py-9">
          {/* Logo NEXAMed cố định (không đổi theo phòng khám): điện thoại dùng biểu tượng N+, màn lớn dùng logo ngang. */}
          <img src="/brand/nexamed-icon.svg" alt="NEXAMed" className="h-10 w-10 flex-shrink-0 rounded-lg desktop:hidden" />
          <img src="/brand/nexamed-logo-horizontal.svg" alt="NEXAMed" className="hidden h-9 w-auto self-start desktop:block" />
          <p className="text-[13px] font-medium leading-tight text-slate-700 desktop:hidden">Phần mềm quản lý phòng khám</p>

          <p className="hidden max-w-[24ch] text-[22px] font-semibold leading-snug tracking-tight text-slate-900 desktop:block">
            Quản lý phòng khám từ lúc đặt lịch đến lúc thu tiền
          </p>

          <div className="hidden flex-1 desktop:block">
            <p className="mb-3.5 text-xs font-semibold uppercase tracking-wider text-slate-700">Một lượt khám đi qua</p>
            <ol>
              {JOURNEY.map((step, index) => (
                <li key={step.title} className="relative grid grid-cols-[20px_1fr] gap-3.5 pb-[18px] last:pb-0">
                  {index < JOURNEY.length - 1 && <span className="absolute -bottom-0.5 left-[9.5px] top-5 w-px bg-brand-teal/45" aria-hidden="true" />}
                  <span className="mt-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-brand-teal text-white" aria-hidden="true">
                    <Check size={12} weight="bold" />
                  </span>
                  <div>
                    <b className="block text-[15px] font-semibold text-slate-900">{step.title}</b>
                    <span className="mt-0.5 block text-[13px] leading-snug text-slate-700">{step.hint}</span>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          {/* Phiên bản của gói web đang chạy (docs/DECISIONS.md #236) — nhân viên đọc cho bộ phận hỗ trợ khi báo lỗi trước cả khi đăng nhập được. */}
          <p className="hidden text-xs tabular-nums text-slate-700 desktop:block">{version}</p>
        </aside>

        <main className="flex flex-col items-center px-6 pb-[calc(18px+env(safe-area-inset-bottom,0px))] pt-6 desktop:px-12 desktop:pb-6 desktop:pt-9">
          {/* Câu chào theo giờ: nằm trên cùng cột form, ngang hàng với logo ở panel trái (cùng mép trên py-9, cùng ô 36px). */}
          <div className="mb-3 flex w-full max-w-[420px] items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-teal-tint text-brand-teal-active desktop:h-9 desktop:w-9" aria-hidden="true">
              <GreetingIcon period={greeting.period} />
            </span>
            <p className="text-xl font-semibold tracking-tight text-brand-teal-active">{greeting.text}</p>
          </div>

          {/* Chế độ SaaS (#237): tên miền phụ + tên công ty nhận từ địa chỉ truy cập. */}
          {company && (
            <div className="mb-3 hidden w-full max-w-[420px] justify-end desktop:flex">
              <span className="rounded border border-slate-300 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-600">{window.location.host}</span>
            </div>
          )}

          {mustSetPassword ? (
            <LoginSetPasswordForm
              user={mustSetPassword.user}
              accessToken={mustSetPassword.accessToken}
              currentPassword={mustSetPassword.currentPassword}
              companyName={company?.name ?? null}
              onDone={() => navigate('/', { replace: true })}
              onSwitchAccount={switchAccount}
            />
          ) : (
          <form onSubmit={handleSubmit} noValidate className="mb-auto mt-6 w-full max-w-[420px] desktop:my-auto">
            {company && (
              <div className="mb-4 border-b border-slate-300 pb-3.5">
                <span className="mb-2 inline-block rounded border border-slate-300 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-600 desktop:hidden">{window.location.host}</span>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Phòng khám</p>
                <p className="text-lg font-semibold text-slate-900">{company.name}</p>
              </div>
            )}

            <h1 className="text-center text-2xl font-semibold tracking-tight text-slate-900 desktop:text-[26px]">Đăng nhập</h1>
            <p className="mb-5 mt-1.5 text-center text-sm text-slate-600">Nhập thông tin tài khoản của bạn</p>

            {suspended && (
              <AlertBox tone="amber" icon={<Warning size={18} weight="bold" aria-hidden="true" />}>
                Công ty đang tạm ngưng sử dụng. Vui lòng liên hệ nhà cung cấp để được hỗ trợ.
              </AlertBox>
            )}

            <div className="mb-4 flex flex-col gap-4">
              <LoginUsernameField id="username" value={username} onChange={setUsername} disabled={submitting} inputRef={usernameRef} />
              <LoginPasswordField id="password" value={password} onChange={setPassword} disabled={submitting} />
            </div>

            <div aria-live="polite">{renderFailure()}</div>

            <Button type="submit" loading={submitting} disabled={suspended || locked} className="h-12 w-full desktop:h-[46px]">
              Đăng nhập
            </Button>

            <p className="mt-4 text-[13px] leading-relaxed text-slate-600">Quên mật khẩu? Liên hệ quản trị viên để được đặt lại.</p>
          </form>
          )}

          <div className="mt-auto hidden w-full max-w-[420px] border-t border-slate-200 pt-3 text-xs text-slate-600 desktop:block">{mustSetPassword ? 'Nhấn Enter để xác nhận' : 'Nhấn Enter để đăng nhập'}</div>
          <p className="mt-2 text-center text-xs tabular-nums text-slate-600 desktop:hidden">{version}</p>
        </main>
      </div>
    </div>
  );
}
