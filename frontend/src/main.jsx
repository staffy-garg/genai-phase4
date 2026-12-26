import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { ChatProvider } from './context/ChatContext.jsx';
import { DocumentsProvider } from './context/DocumentsContext.jsx';
import { SettingsProvider } from './context/SettingsContext.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <SettingsProvider>
        <DocumentsProvider>
          <ChatProvider>
            <App />
          </ChatProvider>
        </DocumentsProvider>
      </SettingsProvider>
    </BrowserRouter>
  </StrictMode>
);
