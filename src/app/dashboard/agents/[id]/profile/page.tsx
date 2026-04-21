"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Save,
  Loader2,
  AlertTriangle,
  Plus,
  X,
  Shield,
  Award,
  FileText,
  GraduationCap,
  Building2,
  User,
} from "lucide-react";
import { useToast } from "@/components/ui/toast";

// ============================================================
// Interfaces
// ============================================================

interface ProfileData {
  agent_id?: string;
  bio: string | null;
  headshot_url: string | null;
  phone: string | null;
  license_type: string | null;
  license_number: string | null;
  license_state: string | null;
  license_expiration: string | null;
  license_status: string;
  ce_hours_completed: number;
  ce_hours_required: number;
  ce_renewal_deadline: string | null;
  eo_carrier: string | null;
  eo_policy_number: string | null;
  eo_expiration: string | null;
  eo_coverage_amount: string | null;
  designations: string[];
  mls_id: string | null;
  mls_board: string | null;
  nar_member: boolean;
  local_association: string | null;
}

interface LicenseData {
  id: string;
  license_state: string;
  license_number: string;
  license_type: string | null;
  license_expiration: string | null;
  license_status: string;
  is_primary: boolean;
}

interface AgentInfo {
  first_name: string;
  last_name: string;
  email: string;
}

const EMPTY_PROFILE: ProfileData = {
  bio: null,
  headshot_url: null,
  phone: null,
  license_type: null,
  license_number: null,
  license_state: "SC",
  license_expiration: null,
  license_status: "active",
  ce_hours_completed: 0,
  ce_hours_required: 10,
  ce_renewal_deadline: null,
  eo_carrier: null,
  eo_policy_number: null,
  eo_expiration: null,
  eo_coverage_amount: null,
  designations: [],
  mls_id: null,
  mls_board: null,
  nar_member: false,
  local_association: null,
};

const LICENSE_TYPES = [
  { value: "associate", label: "Associate" },
  { value: "broker", label: "Broker" },
  { value: "broker_in_charge", label: "Broker-in-Charge" },
  { value: "property_manager", label: "Property Manager" },
];

const COMMON_DESIGNATIONS = [
  "CRS", "ABR", "GRI", "SRES", "SRS", "RENE", "MRP", "PSA",
];

const US_STATES = [
  "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA",
  "HI","ID","IL","IN","IA","KS","KY","LA","ME","MD",
  "MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ",
  "NM","NY","NC","ND","OH","OK","OR","PA","RI","SC",
  "SD","TN","TX","UT","VT","VA","WA","WV","WI","WY","DC",
];

// ============================================================
// Helpers
// ============================================================

function daysUntil(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const diff = new Date(dateStr).getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

function ExpirationBadge({ dateStr, thresholdDays = 60 }: { dateStr: string | null; thresholdDays?: number }) {
  const days = daysUntil(dateStr);
  if (days === null) return null;
  if (days < 0) {
    return (
      <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
        <AlertTriangle className="h-3 w-3" /> Expired
      </span>
    );
  }
  if (days <= thresholdDays) {
    return (
      <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">
        <AlertTriangle className="h-3 w-3" /> {days}d left
      </span>
    );
  }
  return null;
}

// ============================================================
// Page
// ============================================================

export default function AgentProfilePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { toast } = useToast();

  const [profile, setProfile] = useState<ProfileData>(EMPTY_PROFILE);
  const [licenses, setLicenses] = useState<LicenseData[]>([]);
  const [agentInfo, setAgentInfo] = useState<AgentInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // New license form
  const [showAddLicense, setShowAddLicense] = useState(false);
  const [newLicense, setNewLicense] = useState({
    license_state: "",
    license_number: "",
    license_type: "" as string,
    license_expiration: "",
  });
  const [addingLicense, setAddingLicense] = useState(false);

  // Custom designation input
  const [customDesignation, setCustomDesignation] = useState("");

  // ============================================================
  // Fetch
  // ============================================================

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [profileRes, licensesRes, agentRes] = await Promise.all([
        fetch(`/api/agents/${id}/profile`),
        fetch(`/api/agents/${id}/licenses`),
        fetch(`/api/agents/manage`),
      ]);

      if (profileRes.ok) {
        const data = await profileRes.json();
        if (data.agent_id) {
          setProfile(data);
        }
      }

      if (licensesRes.ok) {
        setLicenses(await licensesRes.json());
      }

      if (agentRes.ok) {
        const teamData = await agentRes.json();
        const agent = teamData.agents?.find((a: { id: string }) => a.id === id);
        if (agent) {
          setAgentInfo({
            first_name: agent.first_name,
            last_name: agent.last_name,
            email: agent.email,
          });
        }
      }
    } catch (err) {
      console.error("Failed to fetch profile data:", err);
      toast("Failed to load profile.", "error");
    } finally {
      setLoading(false);
    }
  }, [id, toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // ============================================================
  // Save Profile
  // ============================================================

  const saveProfile = async () => {
    setSaving(true);
    try {
      const payload = agentInfo
        ? { ...profile, first_name: agentInfo.first_name, last_name: agentInfo.last_name }
        : profile;
      const res = await fetch(`/api/agents/${id}/profile`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const updated = await res.json();
        setProfile(updated);
        toast("Profile saved.", "success");
      } else {
        const data = await res.json().catch(() => ({}));
        toast(data.error ?? "Failed to save profile.", "error");
      }
    } finally {
      setSaving(false);
    }
  };

  // ============================================================
  // License Actions
  // ============================================================

  const addNewLicense = async () => {
    if (!newLicense.license_state || !newLicense.license_number) {
      toast("State and license number are required.", "error");
      return;
    }
    setAddingLicense(true);
    try {
      const res = await fetch(`/api/agents/${id}/licenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          license_state: newLicense.license_state,
          license_number: newLicense.license_number,
          license_type: newLicense.license_type || null,
          license_expiration: newLicense.license_expiration || null,
        }),
      });

      if (res.ok) {
        toast("License added.", "success");
        setNewLicense({ license_state: "", license_number: "", license_type: "", license_expiration: "" });
        setShowAddLicense(false);
        const licensesRes = await fetch(`/api/agents/${id}/licenses`);
        if (licensesRes.ok) setLicenses(await licensesRes.json());
      } else {
        const data = await res.json().catch(() => ({}));
        toast(data.error ?? "Failed to add license.", "error");
      }
    } finally {
      setAddingLicense(false);
    }
  };

  const removeLicense = async (licenseId: string) => {
    const res = await fetch(`/api/agents/${id}/licenses/${licenseId}`, {
      method: "DELETE",
    });

    if (res.ok) {
      toast("License removed.", "success");
      setLicenses((prev) => prev.filter((l) => l.id !== licenseId));
    } else {
      toast("Failed to remove license.", "error");
    }
  };

  // ============================================================
  // Designation helpers
  // ============================================================

  const toggleDesignation = (d: string) => {
    setProfile((prev) => ({
      ...prev,
      designations: prev.designations.includes(d)
        ? prev.designations.filter((x) => x !== d)
        : [...prev.designations, d],
    }));
  };

  const addCustomDesignation = () => {
    const trimmed = customDesignation.trim().toUpperCase();
    if (trimmed && !profile.designations.includes(trimmed)) {
      setProfile((prev) => ({
        ...prev,
        designations: [...prev.designations, trimmed],
      }));
      setCustomDesignation("");
    }
  };

  // ============================================================
  // Render
  // ============================================================

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
      </div>
    );
  }

  const agentName = agentInfo
    ? `${agentInfo.first_name} ${agentInfo.last_name}`
    : "Agent";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={() => router.push("/dashboard/settings")}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              {agentName} &mdash; Compliance Profile
            </h1>
            {agentInfo && (
              <p className="text-sm text-slate-500">{agentInfo.email}</p>
            )}
          </div>
        </div>
        <button
          onClick={saveProfile}
          disabled={saving}
          className="flex items-center gap-2 rounded-lg bg-[#1B2A4A] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#2a3d63] disabled:opacity-50"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          Save Profile
        </button>
      </div>

      {/* Section 1: Personal Info */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="mb-4 flex items-center gap-2">
          <User className="h-5 w-5 text-slate-600" />
          <h2 className="text-lg font-semibold text-slate-900">Personal Info</h2>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">First Name</label>
            <input
              type="text"
              value={agentInfo?.first_name ?? ""}
              onChange={(e) =>
                setAgentInfo((prev) =>
                  prev ? { ...prev, first_name: e.target.value } : prev
                )
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              placeholder="First name"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Last Name</label>
            <input
              type="text"
              value={agentInfo?.last_name ?? ""}
              onChange={(e) =>
                setAgentInfo((prev) =>
                  prev ? { ...prev, last_name: e.target.value } : prev
                )
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              placeholder="Last name"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-sm font-medium text-slate-700">Headshot URL</label>
            <input
              type="url"
              value={profile.headshot_url ?? ""}
              onChange={(e) => setProfile({ ...profile, headshot_url: e.target.value || null })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              placeholder="https://example.com/photo.jpg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-sm font-medium text-slate-700">Bio</label>
            <textarea
              value={profile.bio ?? ""}
              onChange={(e) => setProfile({ ...profile, bio: e.target.value || null })}
              maxLength={500}
              rows={3}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              placeholder="Professional bio (500 characters max)"
            />
            <p className="mt-1 text-xs text-slate-400">
              {(profile.bio ?? "").length}/500
            </p>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Phone</label>
            <input
              type="tel"
              value={profile.phone ?? ""}
              onChange={(e) => setProfile({ ...profile, phone: e.target.value || null })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              placeholder="(843) 555-0123"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Email</label>
            <input
              type="email"
              value={agentInfo?.email ?? ""}
              disabled
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500"
            />
          </div>
        </div>
      </div>

      {/* Section 2: Licensing */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="mb-4 flex items-center gap-2">
          <Shield className="h-5 w-5 text-slate-600" />
          <h2 className="text-lg font-semibold text-slate-900">Licensing</h2>
        </div>

        {/* Primary License */}
        <div className="mb-4 rounded-lg border border-slate-100 bg-slate-50 p-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-700">Primary License</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-600">State</label>
              <select
                value={profile.license_state ?? "SC"}
                onChange={(e) => setProfile({ ...profile, license_state: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {US_STATES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-600">License Number</label>
              <input
                type="text"
                value={profile.license_number ?? ""}
                onChange={(e) => setProfile({ ...profile, license_number: e.target.value || null })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="License #"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-600">Type</label>
              <select
                value={profile.license_type ?? ""}
                onChange={(e) => setProfile({ ...profile, license_type: e.target.value || null })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Select type...</option>
                {LICENSE_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-600">
                Expiration Date
                <ExpirationBadge dateStr={profile.license_expiration} />
              </label>
              <input
                type="date"
                value={profile.license_expiration ?? ""}
                onChange={(e) => setProfile({ ...profile, license_expiration: e.target.value || null })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-600">Status</label>
              <select
                value={profile.license_status}
                onChange={(e) => setProfile({ ...profile, license_status: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="expired">Expired</option>
                <option value="pending">Pending</option>
              </select>
            </div>
          </div>
        </div>

        {/* Additional State Licenses */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-700">Additional State Licenses</h3>
            <button
              onClick={() => setShowAddLicense(!showAddLicense)}
              className="flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add State License
            </button>
          </div>

          {showAddLicense && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs text-slate-600">State</label>
                  <select
                    value={newLicense.license_state}
                    onChange={(e) => setNewLicense({ ...newLicense, license_state: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  >
                    <option value="">Select...</option>
                    {US_STATES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-600">License #</label>
                  <input
                    type="text"
                    value={newLicense.license_number}
                    onChange={(e) => setNewLicense({ ...newLicense, license_number: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-600">Type</label>
                  <select
                    value={newLicense.license_type}
                    onChange={(e) => setNewLicense({ ...newLicense, license_type: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  >
                    <option value="">Select...</option>
                    {LICENSE_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-600">Expiration</label>
                  <input
                    type="date"
                    value={newLicense.license_expiration}
                    onChange={(e) => setNewLicense({ ...newLicense, license_expiration: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </div>
              </div>
              <div className="mt-2 flex justify-end gap-2">
                <button
                  onClick={() => setShowAddLicense(false)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  onClick={addNewLicense}
                  disabled={addingLicense}
                  className="flex items-center gap-1 rounded-lg bg-[#1B2A4A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2a3d63] disabled:opacity-50"
                >
                  {addingLicense && <Loader2 className="h-3 w-3 animate-spin" />}
                  Add License
                </button>
              </div>
            </div>
          )}

          {licenses.length > 0 && (
            <div className="space-y-1">
              {licenses.map((lic) => (
                <div
                  key={lic.id}
                  className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2"
                >
                  <div className="flex items-center gap-3 text-sm">
                    <span className="font-semibold text-slate-700">{lic.license_state}</span>
                    <span className="text-slate-500">{lic.license_number}</span>
                    {lic.license_type && (
                      <span className="rounded bg-slate-200 px-1.5 py-0.5 text-xs text-slate-600">
                        {LICENSE_TYPES.find((t) => t.value === lic.license_type)?.label ?? lic.license_type}
                      </span>
                    )}
                    <ExpirationBadge dateStr={lic.license_expiration} />
                  </div>
                  <button
                    onClick={() => removeLicense(lic.id)}
                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    title="Remove license"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Section 3: E&O Insurance */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="mb-4 flex items-center gap-2">
          <FileText className="h-5 w-5 text-slate-600" />
          <h2 className="text-lg font-semibold text-slate-900">E&O Insurance</h2>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Carrier</label>
            <input
              type="text"
              value={profile.eo_carrier ?? ""}
              onChange={(e) => setProfile({ ...profile, eo_carrier: e.target.value || null })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Insurance carrier name"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Policy Number</label>
            <input
              type="text"
              value={profile.eo_policy_number ?? ""}
              onChange={(e) => setProfile({ ...profile, eo_policy_number: e.target.value || null })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Policy #"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Expiration Date
              <ExpirationBadge dateStr={profile.eo_expiration} />
            </label>
            <input
              type="date"
              value={profile.eo_expiration ?? ""}
              onChange={(e) => setProfile({ ...profile, eo_expiration: e.target.value || null })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Coverage Amount</label>
            <input
              type="text"
              value={profile.eo_coverage_amount ?? ""}
              onChange={(e) => setProfile({ ...profile, eo_coverage_amount: e.target.value || null })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="$1,000,000"
            />
          </div>
        </div>
      </div>

      {/* Section 4: Credentials & Education */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="mb-4 flex items-center gap-2">
          <GraduationCap className="h-5 w-5 text-slate-600" />
          <h2 className="text-lg font-semibold text-slate-900">Credentials & Education</h2>
        </div>

        {/* Designations */}
        <div className="mb-4">
          <label className="mb-2 block text-sm font-medium text-slate-700">Professional Designations</label>
          <div className="mb-2 flex flex-wrap gap-2">
            {COMMON_DESIGNATIONS.map((d) => (
              <button
                key={d}
                onClick={() => toggleDesignation(d)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  profile.designations.includes(d)
                    ? "bg-blue-100 text-blue-700 ring-1 ring-blue-300"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {d}
              </button>
            ))}
          </div>
          {/* Custom designations not in common list */}
          <div className="mb-2 flex flex-wrap gap-2">
            {profile.designations
              .filter((d) => !COMMON_DESIGNATIONS.includes(d))
              .map((d) => (
                <span
                  key={d}
                  className="inline-flex items-center gap-1 rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-700"
                >
                  {d}
                  <button onClick={() => toggleDesignation(d)} className="hover:text-red-600">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={customDesignation}
              onChange={(e) => setCustomDesignation(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addCustomDesignation()}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              placeholder="Add custom..."
            />
            <button
              onClick={addCustomDesignation}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* CE Hours */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">CE Hours Completed</label>
            <input
              type="number"
              step="0.5"
              min="0"
              value={profile.ce_hours_completed}
              onChange={(e) => setProfile({ ...profile, ce_hours_completed: parseFloat(e.target.value) || 0 })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">CE Hours Required</label>
            <input
              type="number"
              step="0.5"
              min="0"
              value={profile.ce_hours_required}
              onChange={(e) => setProfile({ ...profile, ce_hours_required: parseFloat(e.target.value) || 10 })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              CE Renewal Deadline
              {profile.ce_renewal_deadline &&
                profile.ce_hours_completed < profile.ce_hours_required && (
                  <ExpirationBadge dateStr={profile.ce_renewal_deadline} thresholdDays={90} />
                )}
            </label>
            <input
              type="date"
              value={profile.ce_renewal_deadline ?? ""}
              onChange={(e) => setProfile({ ...profile, ce_renewal_deadline: e.target.value || null })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
        {profile.ce_hours_completed < profile.ce_hours_required && profile.ce_renewal_deadline && (
          <div className="mt-2">
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-blue-500 transition-all"
                style={{
                  width: `${Math.min(100, (profile.ce_hours_completed / profile.ce_hours_required) * 100)}%`,
                }}
              />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {profile.ce_hours_completed} / {profile.ce_hours_required} hours
            </p>
          </div>
        )}
      </div>

      {/* Section 5: Association */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="mb-4 flex items-center gap-2">
          <Building2 className="h-5 w-5 text-slate-600" />
          <h2 className="text-lg font-semibold text-slate-900">Association & MLS</h2>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">MLS ID</label>
            <input
              type="text"
              value={profile.mls_id ?? ""}
              onChange={(e) => setProfile({ ...profile, mls_id: e.target.value || null })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="MLS member ID"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">MLS Board</label>
            <input
              type="text"
              value={profile.mls_board ?? ""}
              onChange={(e) => setProfile({ ...profile, mls_board: e.target.value || null })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Coastal Carolinas MLS"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">NAR Member</label>
            <button
              onClick={() => setProfile({ ...profile, nar_member: !profile.nar_member })}
              className={`flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                profile.nar_member
                  ? "border-green-300 bg-green-50 text-green-700"
                  : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Award className="h-4 w-4" />
              {profile.nar_member ? "Yes, NAR Member" : "Not a NAR Member"}
            </button>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Local Association</label>
            <input
              type="text"
              value={profile.local_association ?? ""}
              onChange={(e) => setProfile({ ...profile, local_association: e.target.value || null })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Charleston Trident Association of Realtors"
            />
          </div>
        </div>
      </div>

      {/* Bottom save button */}
      <div className="flex justify-end pb-6">
        <button
          onClick={saveProfile}
          disabled={saving}
          className="flex items-center gap-2 rounded-lg bg-[#1B2A4A] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#2a3d63] disabled:opacity-50"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          Save Profile
        </button>
      </div>
    </div>
  );
}
