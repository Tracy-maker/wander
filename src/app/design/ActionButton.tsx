import {forwardRef} from 'react';
import type {ButtonHTMLAttributes} from 'react';

export type ActionVariant = 'primary' | 'secondary' | 'icon' | 'tab' | 'filter' | 'text' | 'danger';
type Props = ButtonHTMLAttributes<HTMLButtonElement> & {variant?: ActionVariant};

export const ActionButton = forwardRef<HTMLButtonElement, Props>(function ActionButton(
  {variant='secondary', className, type='button', ...props}, ref,
) {
  return <button {...props} type={type} ref={ref} data-variant={variant} className={['ww-control',className].filter(Boolean).join(' ')}/>;
});
