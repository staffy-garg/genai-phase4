import { Link } from 'react-router-dom';
import { EmptyState } from '../components/common/ui.jsx';

export default function NotFound() {
  return (
    <div className="card">
      <EmptyState title="Page not found">
        <Link to="/" className="font-medium text-indigo-700 hover:underline">Back to the dashboard</Link>
      </EmptyState>
    </div>
  );
}
