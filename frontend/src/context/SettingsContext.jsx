// Preferences stored in this browser only.
import { createContext, useContext, useEffect, useState } from 'react';
import { load, save } from '../utils/storage.js';

// Empty strings mean "use the server's default".
export const DEFAULT_SETTINGS = {
  streaming: true,
  temperature: '',
  maxCompletionTokens: '',
  topP: '',
  resultLimit: 3,
  multiQuery: true,
  strategy: 'vector',
  rerank: false, // hybrid search only
};

const SettingsContext = createContext(null);
export const useSettings = () => useContext(SettingsContext);

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(() => ({ ...DEFAULT_SETTINGS, ...load('gka.settings', {}) }));
  useEffect(() => save('gka.settings', settings), [settings]);
  return <SettingsContext value={{ settings, setSettings }}>{children}</SettingsContext>;
}
