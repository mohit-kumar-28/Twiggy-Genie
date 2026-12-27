import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, Users } from "lucide-react";
import { Alert, Button, ErrorState, FoodImage, Skeleton } from "../components/ui";
import { groupsApi } from "../lib/api";

export function GroupJoinPage() {
  const { inviteToken } = useParams<{ inviteToken: string }>();
  const navigate = useNavigate();
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof groupsApi.getInvitePreview>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (!inviteToken) return;
    setLoading(true);
    groupsApi
      .getInvitePreview(inviteToken)
      .then(setPreview)
      .catch((err) => setError(err instanceof Error ? err.message : "Invalid or expired invitation."))
      .finally(() => setLoading(false));
  }, [inviteToken]);

  const handleJoin = async () => {
    if (!inviteToken || joining) return;
    setJoining(true);
    setError(null);
    try {
      const joined = await groupsApi.join(inviteToken);
      navigate(`/groups/${joined.id}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join group.");
      setJoining(false);
    }
  };

  return (
    <div className="narrow">
      <div className="card" style={{ display: "grid", gap: "1rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
          <Users size={22} style={{ color: "var(--color-accent-text)" }} aria-hidden="true" />
          <h1 style={{ margin: 0, fontSize: "1.45rem" }}>Group Order Invitation</h1>
        </div>

        {loading ? (
          <Skeleton height={100} />
        ) : error ? (
          <ErrorState message={error} />
        ) : preview ? (
          <>
            <div className="cart-rest-banner" style={{ padding: "0.85rem", background: "var(--color-bg-secondary)", borderRadius: "var(--radius-md)" }}>
              <FoodImage
                cuisine={preview.restaurant.cuisine}
                dishName={preview.restaurant.cuisine}
                width={64}
                height={64}
                className="cart-rest-thumb"
              />
              <div>
                <strong style={{ fontSize: "1.05rem" }}>{preview.groupName}</strong>
                <p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.88rem" }}>
                  Hosted by <strong>{preview.hostDisplayName}</strong> · {preview.restaurant.name} ({preview.restaurant.cuisine})
                </p>
                <p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.82rem" }}>
                  Participants: {preview.participantCount} / {preview.maxParticipants}
                </p>
              </div>
            </div>

            <Alert variant="info">
              Your personal dietary and allergen settings remain private while adding eligible dishes.
            </Alert>

            <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap" }}>
              <Button
                variant="primary"
                loading={joining}
                onClick={() => void handleJoin()}
                rightIcon={<ArrowRight size={15} />}
              >
                {joining ? "Joining..." : "Join Group Order"}
              </Button>
              <Link to="/groups" className="btn btn-secondary">
                Back to Groups
              </Link>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
