// A User is a person who belongs to ONE organisation and has ONE role there.
// Passwords are never stored in plain text: they are hashed with bcrypt
// automatically before the user is saved.
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { ROLE_VALUES } from '../config/roles.js';
import { DEPARTMENTS } from '../config/departments.js';

// Cost factor for bcrypt: higher = slower to hash = harder to brute-force.
const BCRYPT_SALT_ROUNDS = 10;

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: 120,
    },
    // Unique across the whole platform, so a login email identifies exactly
    // one account (and therefore exactly one organisation).
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address'],
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [8, 'Password must be at least 8 characters'],
      select: false, // never returned by queries unless explicitly requested
    },
    role: {
      type: String,
      enum: { values: ROLE_VALUES, message: 'Role must be one of: ' + ROLE_VALUES.join(', ') },
      required: [true, 'Role is required'],
    },
    organisationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organisation',
      required: [true, 'organisationId is required'],
    },
    // The department this user works in, INSIDE their organisation (a user
    // belongs to exactly one organisation, so membership is organisation-scoped).
    // null = unassigned. There is NO API endpoint that changes it (users can't
    // change their own); it is set by the seed/migration defaults or the
    // server-side `npm run set-department` script.
    department: {
      type: String,
      enum: { values: DEPARTMENTS, message: 'Department must be one of: ' + DEPARTMENTS.join(', ') },
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      // Extra safety: strip the hash even if it was selected.
      transform(doc, ret) {
        delete ret.password;
        return ret;
      },
    },
  },
);

// "List all reviewers in organisation X" — used by approvals/notifications later.
userSchema.index({ organisationId: 1, role: 1 });
// "Users of organisation O in departments [...]": approval notifications.
userSchema.index({ organisationId: 1, department: 1 });

// Hash the password whenever it is new or changed. This only runs on
// .save()/.create(), not on updateOne/findOneAndUpdate — so always change
// passwords by setting user.password and calling user.save().
userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, BCRYPT_SALT_ROUNDS);
});

// Compare a plain-text password with the stored hash (used by login later).
// The user must have been loaded with .select('+password').
userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

export const User = mongoose.model('User', userSchema);
export default User;
