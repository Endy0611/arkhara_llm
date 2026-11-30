from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.config.limits import CONVERSATION_TITLE_MAX, MAX_TOP_K_LIMIT, QUESTION_MAX, TOP_K_MIN

MAX_SELECTED_DOCUMENTS = 50

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=CONVERSATION_TITLE_MAX)]


class CreateConversationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: Title | None = None


class RenameConversationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: Title


class AskQuestionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=QUESTION_MAX)]
    document_scope: Literal["all", "selected"] = "all"
    document_ids: list[UUID] = Field(default_factory=list, max_length=MAX_SELECTED_DOCUMENTS)
    top_k: int | None = Field(default=None, ge=TOP_K_MIN, le=MAX_TOP_K_LIMIT)

    @model_validator(mode="after")
    def _scope_matches_ids(self) -> "AskQuestionRequest":
        if self.document_scope == "selected" and not self.document_ids:
            raise ValueError("document_ids must contain at least one id when document_scope is 'selected'")
        if self.document_scope == "all" and self.document_ids:
            raise ValueError("document_ids must be empty when document_scope is 'all'")
        return self
