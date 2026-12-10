export const qrText = (code: string) => `RK1:${code}`;
export const parseQR = (s: string) => {
  const m = /RK1:([a-z0-9]{4,20})/i.exec(s) || /[?&]g=([a-z0-9]{4,20})/i.exec(s);
  return m ? m[1].toLowerCase() : null;
};
