import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import {
  CITY_FALLBACK_COORDINATES,
  SIX_CITIES,
  type City
} from "@twiggy-genie/shared";
import { Alert, Badge, ConfirmDialog, EmptyState, Skeleton } from "../components/ui";
import { api, ApiClientError, type AddressRecord } from "../lib/api";

export function AddressesPage() {
  const [addresses, setAddresses] = useState<AddressRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [label, setLabel] = useState("Home");
  const [addressLine, setAddressLine] = useState("");
  const [city, setCity] = useState<City>("Bengaluru");
  const [latitude, setLatitude] = useState("12.9784");
  const [longitude, setLongitude] = useState("77.6408");
  const [isDefault, setIsDefault] = useState(false);
  const [saving, setSaving] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadAddresses = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listAddresses();
      setAddresses(res.addresses);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load addresses.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAddresses();
  }, [loadAddresses]);

  const openCreateForm = () => {
    setEditingId(null);
    setLabel("Home");
    setAddressLine("");
    setCity("Bengaluru");
    setLatitude(String(CITY_FALLBACK_COORDINATES.Bengaluru.lat));
    setLongitude(String(CITY_FALLBACK_COORDINATES.Bengaluru.lng));
    setIsDefault(addresses.length === 0);
    setShowForm(true);
  };

  const openEditForm = (addr: AddressRecord) => {
    setEditingId(addr.id);
    setLabel(addr.label);
    setAddressLine(addr.addressLine);
    setCity(addr.city as City);
    setLatitude(String(addr.latitude));
    setLongitude(String(addr.longitude));
    setIsDefault(addr.isDefault);
    setShowForm(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const payload = {
        label: label.trim(),
        addressLine: addressLine.trim(),
        city,
        latitude: Number(latitude),
        longitude: Number(longitude),
        isDefault
      };

      if (editingId) {
        await api.updateAddress(editingId, payload);
      } else {
        await api.createAddress(payload);
      }
      setShowForm(false);
      await loadAddresses();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to save address.");
    } finally {
      setSaving(false);
    }
  };

  const handleSetDefault = async (id: string) => {
    setError(null);
    try {
      await api.setDefaultAddress(id);
      await loadAddresses();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to update default address.");
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await api.deleteAddress(id);
      setConfirmDeleteId(null);
      await loadAddresses();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to delete address.");
    }
  };

  return (
    <div className="narrow" style={{ display: "grid", gap: "1.25rem" }}>
      <div className="profile-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "clamp(1.4rem, 2.5vw, 1.8rem)" }}>Delivery Addresses</h1>
          <p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.9rem" }}>
            Manage your saved locations across our six delivery cities.
          </p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={openCreateForm}>
          <Plus size={16} />
          <span>Add Address</span>
        </button>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      {showForm && (
        <div className="card">
          <h2 style={{ marginTop: 0, fontSize: "1.12rem" }}>
            {editingId ? "Edit Address" : "New Delivery Address"}
          </h2>
          <form className="form-grid" onSubmit={(e) => void handleSubmit(e)}>
            <div className="two-col">
              <div className="field">
                <label htmlFor="addr-label">Label</label>
                <input
                  id="addr-label"
                  className="input"
                  required
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Home / Work"
                />
              </div>
              <div className="field">
                <label htmlFor="addr-city">City</label>
                <select
                  id="addr-city"
                  className="select"
                  value={city}
                  onChange={(e) => {
                    const nextCity = e.target.value as City;
                    setCity(nextCity);
                    if (!editingId) {
                      setLatitude(String(CITY_FALLBACK_COORDINATES[nextCity].lat));
                      setLongitude(String(CITY_FALLBACK_COORDINATES[nextCity].lng));
                    }
                  }}
                >
                  {SIX_CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="field">
              <label htmlFor="addr-line">Address Line</label>
              <input
                id="addr-line"
                className="input"
                required
                minLength={5}
                value={addressLine}
                onChange={(e) => setAddressLine(e.target.value)}
                placeholder="100 Feet Road, Indiranagar, Bengaluru"
              />
            </div>

            <div className="two-col">
              <div className="field">
                <label htmlFor="addr-lat">Latitude</label>
                <input
                  id="addr-lat"
                  className="input"
                  type="number"
                  step="any"
                  required
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="addr-lng">Longitude</label>
                <input
                  id="addr-lng"
                  className="input"
                  type="number"
                  step="any"
                  required
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                />
              </div>
            </div>

            <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.9rem" }}>
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
              />
              <span>Set as default delivery address</span>
            </label>

            <div style={{ display: "flex", gap: "0.6rem" }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? "Saving..." : "Save Address"}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowForm(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {loading ? (
        <div className="card-list">
          <Skeleton height={88} />
          <Skeleton height={88} />
        </div>
      ) : addresses.length === 0 ? (
        <EmptyState
          icon={<MapPin size={26} />}
          title="No saved addresses yet"
          description="Add a delivery address so Twiggy Genie can calculate distance-based ETAs accurately."
          action={
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreateForm}>
              Add Your First Address
            </button>
          }
        />
      ) : (
        <div className="card-list">
          {addresses.map((addr) => (
            <article key={addr.id} className="card address-item-card">
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                  <strong>{addr.label}</strong>
                  {addr.isDefault && (
                    <Badge tone="success">
                      <Check size={12} /> Default
                    </Badge>
                  )}
                </div>
                <p style={{ margin: "0.35rem 0 0.25rem", fontSize: "0.94rem" }}>{addr.addressLine}</p>
                <p className="muted" style={{ margin: 0, fontSize: "0.82rem" }}>
                  {addr.city} · ({addr.latitude.toFixed(4)}, {addr.longitude.toFixed(4)})
                </p>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                {!addr.isDefault && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void handleSetDefault(addr.id)}
                  >
                    Set as Default
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => openEditForm(addr)}
                  aria-label={`Edit ${addr.label}`}
                >
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => setConfirmDeleteId(addr.id)}
                  aria-label={`Delete ${addr.label}`}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={confirmDeleteId !== null}
        title="Delete Address?"
        message="This removes the saved address from your profile. Past orders retain their delivery snapshot."
        confirmLabel="Delete Address"
        destructive
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={() => {
          if (confirmDeleteId) void handleDelete(confirmDeleteId);
        }}
      />
    </div>
  );
}
