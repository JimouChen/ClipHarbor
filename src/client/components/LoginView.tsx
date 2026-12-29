import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, Loader2, LockKeyhole, ShieldCheck } from 'lucide-react';
import { api, ApiError } from '../api';
import { BrandMark } from './BrandMark';

interface LoginViewProps {
  onSuccess: () => void;
  sessionExpired?: boolean;
}

export function LoginView({ onSuccess, sessionExpired = false }: LoginViewProps) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!password || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      await api.login(password);
      setPassword('');
      onSuccess();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '无法连接服务器，请稍后重试');
      setShakeKey((value) => value + 1);
      inputRef.current?.focus();
      inputRef.current?.select();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-screen">
      <div className="ambient-orb ambient-orb-one" />
      <div className="ambient-orb ambient-orb-two" />
      <main className="login-card-wrap">
        <section className={`login-card ${shakeKey ? 'login-card-entered' : ''}`}>
          <div key={shakeKey} className={shakeKey ? 'shake' : undefined}>
            <div className="login-brand-row">
              <BrandMark size={60} />
              <span className="private-pill">
                <LockKeyhole size={12} strokeWidth={2.4} />
                PRIVATE
              </span>
            </div>
            <h1>欢迎回到 ClipHarbor</h1>
            <p className="login-subtitle">你的私人停靠收纳处，在任意设备间安心传递文字。</p>

            {sessionExpired && !error && (
              <div className="session-notice" role="status">
                登录状态已失效，请重新输入密码。
              </div>
            )}

            <form onSubmit={handleSubmit} className="login-form">
              <label htmlFor="access-password" className="field-label">
                访问密码
              </label>
              <div className={`password-field ${error ? 'password-field-error' : ''}`}>
                <LockKeyhole className="field-leading-icon" size={18} />
                <input
                  ref={inputRef}
                  id="access-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  autoComplete="current-password"
                  placeholder="输入你的专属密码"
                  aria-invalid={Boolean(error)}
                  aria-describedby="password-feedback"
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (error) setError('');
                  }}
                  onKeyUp={(event) => setCapsLock(event.getModifierState('CapsLock'))}
                  onKeyDown={(event) => setCapsLock(event.getModifierState('CapsLock'))}
                  onBlur={() => setCapsLock(false)}
                />
                <button
                  type="button"
                  className="icon-button password-toggle"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? '隐藏密码' : '显示密码'}
                  title={showPassword ? '隐藏密码' : '显示密码'}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <div id="password-feedback" className="field-feedback" aria-live="polite">
                {error ? (
                  <span className="field-error">{error}</span>
                ) : capsLock ? (
                  <span className="caps-lock-hint">大写锁定已开启</span>
                ) : null}
              </div>
              <button type="submit" className="primary-button login-submit" disabled={!password || submitting}>
                {submitting ? (
                  <>
                    <Loader2 size={18} className="spin" />
                    正在验证…
                  </>
                ) : (
                  <>
                    进入收纳处
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>

            <div className="login-security-note">
              <ShieldCheck size={15} />
              <span>仅限本人访问 · 会话有效期 30 天</span>
            </div>
          </div>
        </section>
        <p className="login-footer">ClipHarbor · 简单、安静、只属于你</p>
      </main>
    </div>
  );
}
