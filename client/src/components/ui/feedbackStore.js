import { createContext, useContext } from 'react';

export const FeedbackContext = createContext({
  toast: () => {},
  confirmar: () => Promise.resolve(true),
});

export function useFeedback() {
  return useContext(FeedbackContext);
}
