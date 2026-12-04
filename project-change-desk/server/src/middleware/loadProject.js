// loadProject: finds the project in the URL (:projectId) INSIDE the logged-in
// user's organisation and puts it on req.project. Use after `authenticate`.
//
// The query filters by BOTH the project id and req.user.organisationId, so
// changing the id in the URL to another organisation's project gives
// 404 "Project not found", exactly like a project that doesn't exist.
// We don't answer 403, because that would confirm the project exists.
import { findProjectForOrganisation } from '../services/project.service.js';
import { ApiError } from '../utils/ApiError.js';

export async function loadProject(req, res, next) {
  const project = await findProjectForOrganisation(req.user.organisationId, req.params.projectId);
  if (!project) throw new ApiError(404, 'Project not found');
  req.project = project;
  next();
}
