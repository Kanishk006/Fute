// const toast = useToast();  toast.success('Saved');  toast.error('Could not save', 'Details…');
import { useContext } from 'react';
import { ToastContext } from './toastContext.js';

export function useToast() {
  const value = useContext(ToastContext);
  if (!value) throw new Error('useToast() must be used inside <ToastProvider>');
  return value;
}
