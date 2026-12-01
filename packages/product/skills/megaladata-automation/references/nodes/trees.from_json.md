# JSON to tree

<!-- mode: auto_structure -->
## Execute and read

Execute and fully read the source first. Use one row with a nonempty string
containing an object or a root array of objects. Import an array from a file
into one string field without splitting on commas. For REST, use the actual
`Response` from output 0, then verify `HttpStatusCode` on output 1 by
`RequestID`. Use the native tree chain for one response with record arrays,
including nested arrays. Follow the [REST card](integration.rest_request.md)
for several documents in separate rows. Preserve the requested tree.

Use `mode:"auto_structure"`, `parameters:{json_field:"Document",root_mode:"auto"}`,
and `finish:"execute"`. Set the input field's exact technical name. Output 0
is a native typed tree. Use `read:{ports:[],sample_rows:0,require_exact_numbers:false}`
to connect the complete output to [Tree to table](trees.to_table.md) in the
same scenario. Dock verifies the port schema of that execution.

For a preview, use `read:{ports:[0],sample_rows:100,require_exact_numbers:true}`.
`tree.schema` reports order, names, types, and containers. `tree.instances`
reports a prefix of the tree in native order. The last branch can be partial.
With `sample_complete:false`, `tree.node_count` counts returned instances.
The preview reads up to 256 instances, depth 16, and 1 MiB. A separate limit
bounds the response delivered to the model. Use the native connection for
larger results. If the effect is unknown, follow `operation.recover`.

## Supported JSON

Dock accepts a source row of up to 512 KiB after JSON encoding, including
other fields, up to 256 schema nodes, and JSON depth 16. Supported structures
include nested and sibling object arrays, homogeneous scalar arrays, and
equal leaf names in different branches. An empty array needs a nonempty
typed array at the same path in another record. It contributes zero instances.
An empty object such as `details:{}` keeps a container with NULL leaves defined
by other records. Duplicate keys, mixed scalar arrays, manual schemas, XSD,
and forced roots are unsupported. `parameters:{}` preserves current settings.

Int64 values are exact decimal strings. Empty string, false, and zero remain
distinct. Missing scalars and JSON null give typed NULL. DateTime input uses
`YYYY-MM-DDThh:mm:ss` and returns civil `YYYY-MM-DDTHH:MM:SS.mmm` with
`precision:"millisecond"` and `representation:"local_datetime"`. Preserve local time.

Mixed scalar types for one field produce a `variant` leaf with the native
`cell_type` and `precision:"exact_native"`. Integer and real values are
decimal strings, Boolean is a logical value, and NULL is
`is_null:true,value:null`.
<!-- /mode -->
