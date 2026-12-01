/** Error with an HTTP status. The message is shown to the user, so it is in Portuguese. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    /** Optional message per field, e.g. { slug: "Este link já está em uso" } */
    public readonly fieldErrors?: Record<string, string>,
  ) {
    super(message)
  }
}
