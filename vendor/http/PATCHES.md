# SiteGore's copy of Blood's `pkg/http`

This folder is `pkg/http` from Blood v0.0.23 (commit `f3fc22cb0beab5bef698feaf274a7d472deb61af`), without its tests and refusal fixtures, under Blood's MIT license in `LICENSE`. SiteGore's `cms`, `kit` and `site` use it instead of the `.Blood` package.

## The change

`h1/conn.blood`, `fresh_state`: a new connection accepts a request head of up to 32 KiB in up to 100 header lines. Upstream it is 8 KiB and 32 lines, and one more line or byte gets `431`.

Behind Railway's edge, which adds 8 header lines and accepts up to 32 KB of headers, 32 lines left a browser 24 of its own. The admin's autosave failed with 8 extra headers and the sign-in form with 7. 32 KiB matches what the edge itself accepts.

Blood has `Conn.with_limits` and `http.ConnLimits` for exactly this, but in 0.0.23 the server still never calls them and `ServeOptions` has no field that reaches them. The `package.blood` here declares `html`, `schedule`, `tls` and `tls.io` as `.Blood` packages, and has no test dependencies or batches. Nothing else differs: this diff lists only those two files, the removed tests and fixtures, `LICENSE` and this file.

```sh
git -C /path/to/blood archive v0.0.23 pkg/http | tar -x -C /tmp
diff -r /tmp/pkg/http vendor/http
```

## Upgrading Blood

When Blood lets a server set these limits, delete this folder, remove `vendor/http` from `workspace.blood`, put `source: .Blood` back on the `http` dependency in `cms`, `kit` and `site`, run `blood pkg lock`, and set the limits where `cms/main.blood` and `site/main.blood` build `http.ServeOptions`. Until then, upgrading Blood means copying the new `pkg/http` here and applying the same change.
