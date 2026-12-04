import { listProjectsForOrganisation, toPublicProject } from '../services/project.service.js';

// GET /api/projects
// The organisation comes from req.user (set by `authenticate` from the
// database), NEVER from req.body, req.query or request headers. Adding
// ?organisationId=... to the URL has no effect.
export async function listProjects(req, res) {
  const projects = await listProjectsForOrganisation(req.user.organisationId);
  res.status(200).json({
    success: true,
    count: projects.length,
    projects: projects.map(toPublicProject),
  });
}
