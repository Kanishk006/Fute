// Project data access. Every function takes the organisationId of the
// LOGGED-IN user (from req.user) and filters by it inside the database query,
// so another organisation's projects are never even loaded.
import mongoose from 'mongoose';
import { Project } from '../models/index.js';

// One project, only if it belongs to this organisation. Returns null otherwise
// (also for ids that aren't valid ObjectIds, instead of a database cast error).
export function findProjectForOrganisation(organisationId, projectId) {
  if (!mongoose.isValidObjectId(projectId)) return Promise.resolve(null);
  return Project.findOne({ _id: projectId, organisationId })
    .select('name organisationId currentApprovedVersion')
    .lean();
}

export function listProjectsForOrganisation(organisationId) {
  return Project.find({ organisationId })
    .select('name description organisationId currentApprovedVersion createdAt updatedAt')
    .sort({ name: 1 })
    .lean();
}

export function toPublicProject(project) {
  return {
    id: String(project._id),
    name: project.name,
    description: project.description,
    organisationId: String(project.organisationId),
    currentApprovedVersion: project.currentApprovedVersion,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}
