// An Organisation is a TENANT: one customer company using the platform.
// Every user, project and document points back to exactly one organisation
// through an `organisationId` field — that is what keeps tenants apart.
import mongoose from 'mongoose';
import { ROLES, ROLE_VALUES } from '../config/roles.js';

const HEX_COLOUR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

// Look & feel for the organisation's workspace (shown in the UI later).
const brandingSchema = new mongoose.Schema(
  {
    logoUrl: { type: String, trim: true, default: '' },
    primaryColor: {
      type: String,
      trim: true,
      default: '#1f4b99',
      match: [HEX_COLOUR, 'primaryColor must be a hex colour like #1f4b99'],
    },
    accentColor: {
      type: String,
      trim: true,
      default: '#f2a900',
      match: [HEX_COLOUR, 'accentColor must be a hex colour like #f2a900'],
    },
  },
  { _id: false }, // embedded object, not its own document
);

// How change approval works for this organisation (enforced in a later step).
const approvalSettingsSchema = new mongoose.Schema(
  {
    // How many approvals a change needs before it is accepted.
    requiredApprovals: { type: Number, default: 1, min: 1, max: 10 },
    // Which roles are allowed to approve or reject changes.
    approverRoles: {
      type: [{ type: String, enum: ROLE_VALUES }],
      default: [ROLES.REVIEWER],
    },
    // Can the person who uploaded a version also approve it?
    allowSelfApproval: { type: Boolean, default: false },
  },
  { _id: false },
);

const organisationSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Organisation name is required'],
      trim: true,
      maxlength: 120,
    },
    // URL-friendly unique identifier, e.g. "alpha".
    slug: {
      type: String,
      required: [true, 'Organisation slug is required'],
      unique: true, // creates a unique index: no two organisations share a slug
      lowercase: true,
      trim: true,
      match: [/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug may only contain a-z, 0-9 and single hyphens'],
    },
    branding: { type: brandingSchema, default: () => ({}) },
    approvalSettings: { type: approvalSettingsSchema, default: () => ({}) },
  },
  { timestamps: true }, // adds createdAt and updatedAt automatically
);

export const Organisation = mongoose.model('Organisation', organisationSchema);
export default Organisation;
