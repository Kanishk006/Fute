// A Project is a real-estate project (e.g. "Cedar Heights") owned by one
// organisation. Its brief is stored as a series of Document versions.
import mongoose from 'mongoose';

const projectSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Project name is required'],
      trim: true,
      maxlength: 160,
    },
    description: { type: String, trim: true, default: '', maxlength: 2000 },
    organisationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organisation',
      required: [true, 'organisationId is required'],
    },
    // The `version` number of the Document currently approved for this
    // project. null until the first version is approved (approval flow comes later).
    currentApprovedVersion: {
      type: Number,
      default: null,
      min: [1, 'currentApprovedVersion must be 1 or higher'],
      validate: {
        validator: (v) => v === null || Number.isInteger(v),
        message: 'currentApprovedVersion must be a whole number',
      },
    },
  },
  { timestamps: true },
);

// A project name is unique WITHIN an organisation (Alpha and Beta could both
// have a "Cedar Heights" without clashing). Also serves "list projects for
// organisation X" queries, because organisationId is the first key.
projectSchema.index({ organisationId: 1, name: 1 }, { unique: true });

export const Project = mongoose.model('Project', projectSchema);
export default Project;
