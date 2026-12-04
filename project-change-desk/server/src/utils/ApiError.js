// A regular Error that also carries an HTTP status code.
// Usage in a controller:  throw new ApiError(404, 'Project not found');
// The error handler middleware reads `statusCode` to build the response.
export class ApiError extends Error {
  constructor(statusCode, message, details) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.details = details; // optional extra info, e.g. validation errors
  }
}
