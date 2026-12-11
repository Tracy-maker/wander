import type { ReactNode } from "react";

const Temperature = ({ children }: { children: ReactNode }) => {
    return <span>{children}&deg;</span>;
  };
  export default Temperature;
