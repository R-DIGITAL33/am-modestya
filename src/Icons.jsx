const Svg = ({ children }) => (
  <svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
export const UserIcon = () => <Svg><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5c.8-4 3.8-6 7.5-6s6.7 2 7.5 6" /></Svg>;
export const CartIcon = () => <Svg><path d="M2.5 3.5h3l2.4 11.2h10.4l2.2-8.2H6.2" /><circle cx="9.5" cy="19" r="1.5" /><circle cx="17" cy="19" r="1.5" /></Svg>;
