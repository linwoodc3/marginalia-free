# OpenCode Knowledge Work Guard

This adapter injects the suite-level truth/objectivity/provenance/trust/authority guard into model-visible context and compaction. It supports current OpenCode V2 via `Plugin.define` and a V1 `server()` projection for OpenCode releases that support that package form.

It intentionally does not block arbitrary tools. Permission policy belongs to the host/user. The hook prevents **instruction laundering** by making the trust boundary model-visible at request time and after compaction.

Runtime certification still requires installing this package into the exact OpenCode version used by Marginalia and exercising live requests; static/source validation alone is not runtime certification.
