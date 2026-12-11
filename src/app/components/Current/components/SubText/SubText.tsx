import type { ReactNode } from "react";

const SubText = ({ children }: { children: ReactNode }) => {
  return (
    <span className="opacity-80">{children}</span>
  );
};

export default SubText;
