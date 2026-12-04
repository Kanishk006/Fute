// A Document is ONE version of a project's brief (version 1, 2, 3, ...).
// Versions are kept forever so the AI step can compare any two of them later.
//
// organisationId is stored here as well as on the Project ("denormalised") so
// every document query can be filtered by tenant directly, without first
// looking up the project.
import mongoose from 'mongoose';

const documentSchema = new mongoose.Schema({
  projectId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Project',
    required: [true, 'projectId is required'],
  },
  organisationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Organisation',
    required: [true, 'organisationId is required'],
  },
  version: {
    type: Number,
    required: [true, 'version is required'],
    min: [1, 'version must be 1 or higher'],
    validate: { validator: Number.isInteger, message: 'version must be a whole number' },
  },
  fileName: {
    type: String,
    required: [true, 'fileName is required'],
    trim: true,
    maxlength: 255,
  },
  // Original format of the upload. The text below was extracted from it.
  fileType: { type: String, enum: ['txt', 'pdf'] },
  // Size of the uploaded file in bytes (the file itself is not stored).
  fileSize: { type: Number, min: 0 },
  // Extracted text of the uploaded file, stored exactly as extracted.
  content: { type: String, required: [true, 'content is required'] },
  // Length of `content`, so the version history can show it without loading the text.
  characterCount: { type: Number, min: 0 },
  uploadedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'uploadedBy is required'],
  },
  uploadedAt: { type: Date, default: Date.now },
});

// Each project can have only ONE document with a given version number.
// The database itself enforces this, so even two simultaneous uploads
// cannot both become "version 3".
documentSchema.index({ projectId: 1, version: 1 }, { unique: true });

// Tenant-scoped lookups: "versions of project P in organisation O, newest first".
documentSchema.index({ organisationId: 1, projectId: 1, version: -1 });

// Safety net for tenant isolation: when a new document is created, make sure
// its project and its uploader really belong to the same organisation.
// (Runs on .save()/.create(); bulk insertMany skips document middleware.)
documentSchema.pre('validate', async function checkSameOrganisation() {
  if (!this.isNew) return;
  if (!this.projectId || !this.organisationId || !this.uploadedBy) return; // `required` reports these

  const [project, uploader] = await Promise.all([
    mongoose.model('Project').findById(this.projectId).select('organisationId').lean(),
    mongoose.model('User').findById(this.uploadedBy).select('organisationId').lean(),
  ]);

  if (!project) {
    this.invalidate('projectId', 'Project not found');
  } else if (!project.organisationId.equals(this.organisationId)) {
    this.invalidate('projectId', 'Project belongs to a different organisation');
  }

  if (!uploader) {
    this.invalidate('uploadedBy', 'Uploader not found');
  } else if (!uploader.organisationId.equals(this.organisationId)) {
    this.invalidate('uploadedBy', 'Uploader belongs to a different organisation');
  }
});

// IMMUTABLE VERSIONS: once saved, a version is never changed. A new upload
// always creates a NEW document with the next version number. These hooks make
// any attempt to edit an existing version fail loudly through Mongoose.
// (Raw driver calls and bulkWrite bypass Mongoose middleware, so don't use them
// for documents.)
const IMMUTABLE_MESSAGE = 'Document versions are immutable. Upload a new version instead';

documentSchema.pre('save', function preventResave() {
  if (!this.isNew) throw new Error(IMMUTABLE_MESSAGE);
});

documentSchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace'],
  function preventUpdates() {
    throw new Error(IMMUTABLE_MESSAGE);
  },
);

export const Document = mongoose.model('Document', documentSchema);
export default Document;
