# Vendored sources

Copied unchanged on 2026-12-15 from the s40homebrew SDK checkout (the `homebrew` directory), where they are
local apps, not part of the upstream repository (see `../sdk.lock`). `build.sh` compiles them with `src/`.

| File | Source in the SDK checkout | sha256 |
| --- | --- | --- |
| `Tls.java` | `apps/dot_chat/src/Tls.java` | `f79f8410f27797c6719f9b72c40a2a1966c2c1a0853984d84ec5dd01e7d448ba` |
| `TlsCert.java` | `apps/dot_chat/src/TlsCert.java` | `b4d27e63a0b52d0bdeb27ed625f7ed7fb611a5081b92f5637a1c25f3854e2d09` |
| `TlsCrypto.java` | `apps/dot_chat/src/TlsCrypto.java` | `c0e6de004d14a4d0f669953e8f70f6142ebca280ff8711b6c9398a52a385bd45` |
| `TlsHttp.java` | `apps/dot_chat/src/TlsHttp.java` | `117761d6f5f2c63bdf2e29c938870cadc02791e80571bffc2da4d15961163e25` |
| `TlsPk.java` | `apps/dot_chat/src/TlsPk.java` | `9bbaadea6143d811970db05350f920a91e17f57b4e218c2d48f5508f01d51ce0` |
| `TlsX25519.java` | `apps/dot_chat/src/TlsX25519.java` | `becd8c8b5a21dec879b2bacca9b8a04106981a3dfe800239264adc9204a3f832` |
| `SecCore.java` | `apps/dot_chat/src/SecCore.java` | `b07960915f3c70ede4319f26e46e149aa0173ec925418c87052bd7744229560b` |
| `BgCore.java` | `apps/bg_peek/src/BgCore.java` | `44deb85dd75fc75c882396dfcebeff40b9d585427a49d79fd1fa5376b314f1d2` |

Check: `shasum -a 256 vendor/*.java`.
