import React from "react";

type Props = React.HTMLAttributes<HTMLElement> & { children?: React.ReactNode };

export const Select: React.FC<Props> = (props) => <div {...props} />;
export const SelectTrigger: React.FC<Props> = (props) => <div {...props} />;
export const SelectValue: React.FC<Props> = (props) => <span {...props} />;
export const SelectContent: React.FC<Props> = (props) => <div {...props} />;
export const SelectItem: React.FC<React.LiHTMLAttributes<HTMLLIElement> & { value?: string }> = (props) => (
  <div role="option" {...props} />
);

export default Select;