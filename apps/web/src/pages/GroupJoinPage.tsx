import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { groupsApi } from "../lib/api";

export function GroupJoinPage() {
  const { inviteToken } = useParams<{ inviteToken: string }>();
  const navigate = useNavigate();
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof groupsApi.getInvitePreview>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (!inviteToken) return;
    groupsApi
      .getInvitePreview(inviteToken)
      .then(setPreview)
      .catch((err) => setError(err instanceof Error ? err.message : "Invalid invitation."));
  }, [inviteToken]);

  const handleJoin = async () => {
    if (!inviteToken) return;
    setJoining(true);
    setError(null);
    try {
      const joined = await groupsApi.join(inviteToken);
      // Remove raw invite token from browser URL immediately after joining
      navigate(`/groups/${joined.id}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join group.");
      setJoining(false);
    }
  };

  return (
    <div className="narrow">
      <div className="card">
        <h1 style={{ marginTop: 0 }}>Group Order Invitation</h1>
        {error && <div className="alert alert-error">{error}</div>}
        {preview && (
          <div style={{ display: "grid", gap: "0.75rem" }}>
            <p>
              <strong>{preview.hostDisplayName}</strong> invited you to <strong>{preview.groupName}</strong>
            </p>
            <p className="muted">
              Restaurant: {preview.restaurant.name} ({preview.restaurant.cuisine}) · Participants:{" "}
              {preview.participantCount}/{preview.maxParticipants}
            </p>
            <button type="button" className="btn btn-primary" disabled={joining} onClick={() => void handleJoin()}>
              {joining ? "Joining..." : "Join Group Order"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
