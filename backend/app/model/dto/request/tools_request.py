from pydantic import BaseModel, ConfigDict


class UpdateToolSettingsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tools_enabled: bool
    internet_tools_enabled: bool
