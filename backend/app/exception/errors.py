"""Application errors. Each maps to one code from spec Part 17 (plus decisions D-2)."""

from typing import Any


class AppError(Exception):
    code = "INTERNAL_ERROR"
    status_code = 500
    message = "An unexpected error occurred."

    def __init__(self, message: str | None = None, details: Any = None) -> None:
        self.message = message or type(self).message
        self.details = details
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
