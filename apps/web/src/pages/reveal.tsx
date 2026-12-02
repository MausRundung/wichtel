import { Navigate, useParams } from 'react-router';

export function RevealPage() {
  const { gid } = useParams();
  return <Navigate to={`/g/${gid}`} replace />;
}
