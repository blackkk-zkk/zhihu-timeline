import { NavLink } from 'react-router-dom';
import { isMock } from '../api';

export function TopBar() {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <NavLink to="/" className="brand">
          <Logo />
          <span>知乎时间轴</span>
        </NavLink>
        <nav>
          <NavLink to="/" end>
            话题演变
          </NavLink>
        </nav>
      </div>
      {isMock && <div className="mock-banner">示例数据：当前页面的内容均为虚构，只用于演示界面，不代表真实回答或统计。</div>}
    </header>
  );
}

/** 标志：一把年份刻度尺上的指针 */
function Logo() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
      <rect x="1" y="1" width="24" height="24" rx="7" fill="var(--brand)" />
      <path d="M6 17.5h14" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M7.5 17.5v-2.5M10.5 17.5v-1.6M13.5 17.5v-2.5M16.5 17.5v-1.6M19.5 17.5v-2.5" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" opacity=".8" />
      <path d="M15 6.5v8" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      <circle cx="15" cy="6.5" r="2" fill="#fff" />
    </svg>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { v: T; label: string; disabled?: boolean }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="radiogroup">
      {options.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={value === o.v} className={value === o.v ? 'on' : ''} disabled={o.disabled} onClick={() => onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Loading({ text = '加载中' }: { text?: string }) {
  return (
    <div className="state">
      <span className="spinner" />
      {text}
    </div>
  );
}

export function ErrorBox({ text }: { text: string }) {
  return (
    <div className="state error">
      <b>出错了</b>
      <span>{text}</span>
      <NavLink to="/">回到首页</NavLink>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      知乎时间轴 · 2026 知乎黑客松「AI × 知识与探索」参赛原型 · 所有摘句均链接回原回答，占比只代表本次抽样
    </footer>
  );
}
