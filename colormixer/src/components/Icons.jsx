export const Logo = () => (
  <svg viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="11" cy="12" r="9.5" fill="#d5283d" />
    <circle cx="21" cy="12" r="9.5" fill="#ffe700" style={{ mixBlendMode: 'multiply' }} />
    <circle cx="16" cy="20.5" r="9.5" fill="#0063d4" style={{ mixBlendMode: 'multiply' }} />
  </svg>
);

const Icon = ({ children }) => <svg viewBox="0 0 24 24" aria-hidden="true">{children}</svg>;

export const HelpIcon = () => <Icon><path d="M8.5 9a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.2-1.5 2.3M12 18.2v.1" /></Icon>;
export const BarsIcon = () => <Icon><path d="M5 19v-6M12 19V5M19 19v-9" /></Icon>;
export const SlidersIcon = () => <Icon><path d="M4 8h8M18 8h2M4 16h2M12 16h8" /><circle cx="15" cy="8" r="2.5" /><circle cx="9" cy="16" r="2.5" /></Icon>;
export const RestartIcon = () => <Icon><path d="M5 9a7.5 7.5 0 1 1-.6 5M5 4v5h5" /></Icon>;
export const CloseIcon = () => <Icon><path d="M6 6l12 12M18 6L6 18" /></Icon>;
