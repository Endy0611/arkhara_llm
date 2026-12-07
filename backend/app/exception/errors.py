"""Application errors. Each maps to one code from spec Part 17 (plus decisions D-2)."""

from typing import Any


class AppError(Exception):
    code = "INTERNAL_ERROR"
    status_code = 500
    message = "An unexpected error occurred."

    def __init__(self, message: str | None = None, details: Any = None, headers: dict[str, str] | None = None) -> None:
        self.message = message or type(self).message
        self.details = details
        # Extra response headers, for example Retry-After.
        self.headers = headers
        super().__init__(self.message)


class ValidationAppError(AppError):
    code, status_code, message = "VALIDATION_ERROR", 422, "The request is invalid."


class InvalidFileError(AppError):
    code, status_code, message = "INVALID_FILE", 422, "The file is not a valid PDF."


class FileTooLargeError(AppError):
    code, status_code, message = "FILE_TOO_LARGE", 413, "The file exceeds the maximum upload size."


class DuplicateDocumentError(AppError):
    code, status_code, message = "DUPLICATE_DOCUMENT", 409, "This document has already been uploaded."


class DocumentProcessingError(AppError):
    code, status_code, message = "DOCUMENT_PROCESSING_FAILED", 422, "The document could not be processed."


class DocumentBusyError(AppError):
    code, status_code, message = (
        "DOCUMENT_BUSY",
        409,
        "The document is still being processed. Try again when it finishes.",
    )


class DocumentNotFoundError(AppError):
    code, status_code, message = "DOCUMENT_NOT_FOUND", 404, "Document not found."


class ConversationNotFoundError(AppError):
    code, status_code, message = "CONVERSATION_NOT_FOUND", 404, "Conversation not found."


class MessageNotFoundError(AppError):
    code, status_code, message = "MESSAGE_NOT_FOUND", 404, "Message not found."


class MessageBusyError(AppError):
    code, status_code, message = "MESSAGE_BUSY", 409, "A response is still being generated for this message."


class NoReadyDocumentsError(AppError):
    code, status_code, message = "NO_READY_DOCUMENTS", 422, "No indexed documents are available. Upload a PDF first."


class OllamaUnavailableError(AppError):
    code, status_code, message = "OLLAMA_UNAVAILABLE", 503, "The local AI runtime is unavailable."


class ModelNotFoundError(AppError):
    code, status_code, message = "MODEL_NOT_FOUND", 422, "The requested model is not installed in Ollama."


class EmbeddingFailedError(AppError):
    code, status_code, message = "EMBEDDING_FAILED", 502, "Embedding generation failed."


class RetrievalFailedError(AppError):
    code, status_code, message = "RETRIEVAL_FAILED", 500, "Retrieving document chunks failed."


class GenerationFailedError(AppError):
    code, status_code, message = "GENERATION_FAILED", 502, "The local model failed to generate an answer."


class InvalidConfigurationError(AppError):
    code, status_code, message = "INVALID_CONFIGURATION", 422, "The configuration is invalid."


class StorageError(AppError):
    code, status_code, message = "STORAGE_ERROR", 500, "A local storage operation failed."


class NotFoundError(AppError):
    code, status_code, message = "NOT_FOUND", 404, "Resource not found."


class PayloadTooLargeError(AppError):
    code, status_code, message = "REQUEST_TOO_LARGE", 413, "The request body is too large."


class BotNotFoundError(AppError):
    code, status_code, message = "BOT_NOT_FOUND", 404, "Bot not found."


class BotNotReadyError(AppError):
    code, status_code, message = "BOT_NOT_READY", 422, "The bot is not ready to be published."


class InvalidOriginError(AppError):
    code, status_code, message = "INVALID_ORIGIN", 422, "The website address is not valid."


class InvalidBotKeyError(AppError):
    code, status_code, message = "INVALID_BOT_KEY", 401, "The bot key is missing or not valid."


class BotUnavailableError(AppError):
    code, status_code, message = "BOT_UNAVAILABLE", 403, "This bot is not available right now."


class ForbiddenOriginError(AppError):
    code, status_code, message = "FORBIDDEN_ORIGIN", 403, "Requests from this origin are not allowed."


class RateLimitedError(AppError):
    code, status_code, message = "RATE_LIMITED", 429, "Too many requests. Please wait a moment and try again."


class UnauthorizedError(AppError):
    code, status_code, message = "UNAUTHORIZED", 401, "A signed-in user is required."


class ForbiddenError(AppError):
    code, status_code, message = "FORBIDDEN", 403, "Only an administrator can do this."


class QuotaExceededError(AppError):
    code, status_code, message = "QUOTA_EXCEEDED", 422, "You have reached the limit for your account."


class BotBusyError(AppError):
    code, status_code, message = "BOT_BUSY", 503, "The assistant is busy right now. Please try again shortly."
