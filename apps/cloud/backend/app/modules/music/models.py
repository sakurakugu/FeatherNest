"""音乐播放器配置模型。"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, Float, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.shared.db.session import Base
from app.shared.db.timestamps import utcnow

默认音乐音量 = 0.7
默认播放模式 = "list"
默认在线平台 = "netease"
默认在线类型 = "playlist"
默认在线歌单ID = "10046455237"
默认在线接口模板 = "https://api.i-meto.com/meting/api?server=:server&type=:type&id=:id&r=:r"
默认备用在线接口 = [
    "https://api.injahow.cn/meting/?server=:server&type=:type&id=:id",
    "https://api.moeyao.cn/meting/?server=:server&type=:type&id=:id",
]
默认歌单缓存秒数 = 600


class 音乐播放器设置(Base):
    """单行保存音乐播放器配置。"""

    __tablename__ = "music_player_settings"
    __table_args__ = (
        CheckConstraint("id = 1", name="ck_music_player_settings_singleton"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    mode: Mapped[str] = mapped_column(String(20), default="meting", nullable=False)
    volume: Mapped[float] = mapped_column(Float, default=默认音乐音量, nullable=False)
    play_mode: Mapped[str] = mapped_column(String(20), default=默认播放模式, nullable=False)
    show_lyrics: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    meting_api: Mapped[str] = mapped_column(Text, default=默认在线接口模板, nullable=False)
    meting_server: Mapped[str] = mapped_column(String(20), default=默认在线平台, nullable=False)
    meting_type: Mapped[str] = mapped_column(String(20), default=默认在线类型, nullable=False)
    meting_id: Mapped[str] = mapped_column(String(200), default=默认在线歌单ID, nullable=False)
    meting_auth_ciphertext: Mapped[str | None] = mapped_column(Text)
    meting_fallback_apis: Mapped[list] = mapped_column(
        JSONB,
        default=lambda: list(默认备用在线接口),
        nullable=False,
    )
    meting_cache_ttl_seconds: Mapped[int] = mapped_column(
        Integer,
        default=默认歌单缓存秒数,
        nullable=False,
    )
    local_playlist: Mapped[list] = mapped_column(JSONB, default=list, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
        nullable=False,
    )
