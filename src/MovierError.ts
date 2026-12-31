export type MovierErrorCode =
    "HTTP_ERROR" | "INVALID_RESPONSE" | "NETWORK_ERROR" | "NOT_FOUND" | "TIMEOUT";

/** A provider failure without raw request configuration or authorization headers. */
export class MovierError extends Error {
    readonly code: MovierErrorCode;
    readonly status?: number;

    constructor(code: MovierErrorCode, message: string, status?: number) {
        super(message);
        this.name = "MovierError";
        this.code = code;
        this.status = status;
    }
}
