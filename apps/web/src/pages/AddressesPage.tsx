import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import {
  CITY_FALLBACK_COORDINATES,
  SIX_CITIES,
  type City
} from "@twiggy-genie/shared";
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
    <div className="narrow">
      <div className="profile-header">
        <div>
          <h1 style={{ margin: 0, fontSize: "1.5rem" }}>Delivery Addresses</h1>
          <p className="muted" style={{ margin: 0 }}>
            Manage your saved locations across our six delivery cities.
          </p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={openCreateForm}>
          <Plus size={16} />
          <span>Add Address</span>
        </button>
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: "1rem" }}>
          {error}
        </div>
      )}

      {showForm && (
        <div className="card" style={{ marginBottom: "1.25rem" }}>
          <h2 style={{ marginTop: 0 }}>{editingId ? "Edit Address" : "New Delivery Address"}</h2>
          <form className="form-grid" onSubmit={(e) => void handleSubmit(e)}>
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

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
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
        <p className="muted">Loading saved addresses...</p>
      ) : addresses.length === 0 ? (
        <div className="card" style={{ textAlign: "center" }}>
          <MapPin size={28} color="#ff6b35" />
          <h2 style={{ marginBottom: "0.35rem" }}>No saved addresses yet</h2>
          <p className="muted" style={{ marginTop: 0 }}>
            Add a delivery address so Twiggy Genie can estimate delivery ETAs accurately.
          </p>
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreateForm}>
            Add Your First Address
          </button>
        </div>
      ) : (
        <div className="card-list">
          {addresses.map((addr) => (
            <article key={addr.id} className="card">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: "0.75rem"
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <strong>{addr.label}</strong>
                    {addr.isDefault && (
                      <span className="badge-default">
                        <Check size={12} /> Default
                      </span>
                    )}
                  </div>
                  <p style={{ margin: "0.35rem 0 0.25rem" }}>{addr.addressLine}</p>
                  <p className="muted" style={{ margin: 0 }}>
                    {addr.city} ({addr.latitude.toFixed(4)}, {addr.longitude.toFixed(4)})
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
              </div>
            </article>
          ))}
        </div>
      )}

      {confirmDeleteId && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="del-addr-title">
          <div className="modal-card">
            <h2 id="del-addr-title" style={{ marginTop: 0 }}>Delete Address?</h2>
            <p className="muted">
              This removes the saved address from your profile. Past orders keep their original
              delivery snapshot.
            </p>
            <div style={{ display: "flex", gap: "0.6rem", justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirmDeleteId(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => void handleDelete(confirmDeleteId)}
              >
                Delete Address
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
