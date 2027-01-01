"""站点运营内容 Schema。"""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field, field_validator, model_validator

from app.modules.site.defaults import (
    默认个人资料,
    默认书签导航,
    默认横幅,
    默认许可,
    默认项目展示,
    默认站点页脚,
)


class 备案项(BaseModel):
    """页脚里按访问域名匹配的一条备案信息。"""

    domain: str = Field(default="", max_length=255)
    icp: str = Field(default="", max_length=255)
    police_number: str = Field(default="", max_length=255)
    police_code: str = Field(default="", max_length=255)


class 页脚设置(BaseModel):
    """站点页脚与首次运行时间。"""

    copyright_holder: str = Field(default="", max_length=100)
    icp: str = Field(default="", max_length=255)
    beian_list: list[备案项] = Field(default_factory=list)
    started_at: str = Field(default="", max_length=50)

    @field_validator("started_at")
    @classmethod
    def 校验首次运行时间(cls, value: str) -> str:
        """允许留空；填写时必须是 ISO 8601 时间。"""
        文本 = value.strip()
        if not 文本:
            return ""
        try:
            datetime.fromisoformat(文本)
        except ValueError as exc:
            raise ValueError("首次运行时间必须为 ISO 8601 时间") from exc
        return 文本


class 社交链接(BaseModel):
    """个人资料卡与横幅展示的社交链接。"""

    name: str = Field(min_length=1, max_length=60)
    icon: str = Field(default="", max_length=200)
    url: str = Field(min_length=1, max_length=2000)


class 个人资料设置(BaseModel):
    """站点主人的公开资料。"""

    avatar: str = Field(default="", max_length=2000)
    bio: str = Field(default="", max_length=255)
    email: str = Field(default="", max_length=255)
    links: list[社交链接] = Field(default_factory=list)

    @field_validator("email")
    @classmethod
    def 校验邮箱(cls, value: str) -> str:
        """允许留空；填写时做最基本的邮箱格式校验。"""
        文本 = value.strip()
        if not 文本:
            return ""
        if "@" not in 文本 or " " in 文本 or 文本.startswith("@") or 文本.endswith("@"):
            raise ValueError("邮箱格式不正确")
        return 文本


class 横幅设置(BaseModel):
    """首页横幅的标题与打字机欢迎语。"""

    title: str = Field(default="", max_length=255)
    typewriter_texts: list[str] = Field(default_factory=list)


class 许可设置(BaseModel):
    """文章默认许可协议。"""

    name: str = Field(default="", max_length=100)
    url: str = Field(default="", max_length=2000)


class 书签页设置(BaseModel):
    """书签导航页的页面级配置。"""

    title: str = Field(default="", max_length=100)
    description: str = Field(default="", max_length=255)
    favicon_enabled: bool = True
    favicon_api: str = Field(default="", max_length=500)


class 书签项(BaseModel):
    """单个书签。"""

    title: str = Field(min_length=1, max_length=200)
    url: str = Field(min_length=1, max_length=2000)
    desc: str = Field(default="", max_length=500)
    icon: str = Field(default="", max_length=500)
    weight: int = 0
    enabled: bool = True


class 书签分组(BaseModel):
    """书签分组。"""

    id: str = Field(min_length=1, max_length=100)
    name: str = Field(min_length=1, max_length=100)
    icon: str = Field(default="", max_length=200)
    desc: str = Field(default="", max_length=255)
    weight: int = 0
    enabled: bool = True
    items: list[书签项] = Field(default_factory=list)


class 书签导航设置(BaseModel):
    """书签导航页面与分组数据。"""

    page: 书签页设置
    groups: list[书签分组] = Field(default_factory=list)

    @model_validator(mode="after")
    def 校验分组标识(self) -> 书签导航设置:
        """分组 id 用于页面锚点，必须唯一。"""
        ids = [group.id for group in self.groups]
        if len(ids) != len(set(ids)):
            raise ValueError("书签分组 id 不能重复")
        return self


class 项目外链(BaseModel):
    """项目卡片上的外链按钮。"""

    label: str = Field(min_length=1, max_length=60)
    icon: str = Field(default="", max_length=200)
    url: str = Field(min_length=1, max_length=2000)


class 项目项(BaseModel):
    """项目展示页里的一个项目。"""

    id: str = Field(min_length=1, max_length=100)
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=1000)
    image: str = Field(default="", max_length=2000)
    status: str = Field(default="", max_length=50)
    tags: list[str] = Field(default_factory=list)
    published: str = Field(default="", max_length=20)
    weight: int = 0
    link: list[项目外链] = Field(default_factory=list)


class 项目展示设置(BaseModel):
    """项目展示数据。"""

    items: list[项目项] = Field(default_factory=list)

    @model_validator(mode="after")
    def 校验项目标识(self) -> 项目展示设置:
        """项目 id 用于卡片锚点，必须唯一。"""
        ids = [item.id for item in self.items]
        if len(ids) != len(set(ids)):
            raise ValueError("项目 id 不能重复")
        return self


class 站点运营内容(BaseModel):
    """全部站点运营配置（后台保存的完整内容）。"""

    title: str = Field(min_length=1, max_length=100)
    description: str = Field(default="", max_length=500)
    footer: 页脚设置 = Field(default_factory=lambda: 页脚设置.model_validate(默认站点页脚))
    profile: 个人资料设置 = Field(default_factory=lambda: 个人资料设置.model_validate(默认个人资料))
    banner: 横幅设置 = Field(default_factory=lambda: 横幅设置.model_validate(默认横幅))
    license: 许可设置 = Field(default_factory=lambda: 许可设置.model_validate(默认许可))
    bookmarks: 书签导航设置 = Field(
        default_factory=lambda: 书签导航设置.model_validate(默认书签导航)
    )
    projects: 项目展示设置 = Field(
        default_factory=lambda: 项目展示设置.model_validate(默认项目展示)
    )


class 公开站点内容(站点运营内容):
    """前台、SSG、RSS 与移动端读取的公开站点内容。"""

    author: str
    site_url: str
