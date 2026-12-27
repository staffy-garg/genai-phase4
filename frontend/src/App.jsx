import { Route, Routes } from 'react-router-dom';
import Layout from './components/layout/Layout.jsx';
import ApiPlayground from './pages/ApiPlayground.jsx';
import Chat from './pages/Chat.jsx';
import Dashboard from './pages/Dashboard.jsx';
import DocumentDetails from './pages/DocumentDetails.jsx';
import Documents from './pages/Documents.jsx';
import NotFound from './pages/NotFound.jsx';
import RetrievalInspector from './pages/RetrievalInspector.jsx';
import SemanticSearch from './pages/SemanticSearch.jsx';
import Settings from './pages/Settings.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="chat" element={<Chat />} />
        <Route path="documents" element={<Documents />} />
        <Route path="documents/:id" element={<DocumentDetails />} />
        <Route path="search" element={<SemanticSearch />} />
        <Route path="inspector" element={<RetrievalInspector />} />
        <Route path="playground" element={<ApiPlayground />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
