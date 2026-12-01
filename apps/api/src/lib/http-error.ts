/** Error with an HTTP status. The message is shown to the user, so it is in Portuguese. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message)
  }
}
