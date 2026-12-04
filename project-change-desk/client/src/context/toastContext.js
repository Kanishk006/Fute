// The React context for toasts. ToastProvider fills it; useToast() reads it.
import { createContext } from 'react';

export const ToastContext = createContext(null);
