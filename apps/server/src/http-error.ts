/** Error with an HTTP status; the API error handler turns it into `{ error }` with that status. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
