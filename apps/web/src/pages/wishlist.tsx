import { Navigate, useParams } from 'react-router';

export function WishlistPage() {
  const { gid } = useParams();
  return <Navigate to={`/g/${gid}`} replace />;
}
