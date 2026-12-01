# Tree to table

<!-- mode: selected_nodes -->
## Configure

Connect input 0 to the native tree port. Execute [JSON to tree](trees.from_json.md)
first with `finish:"execute"`. For a large tree use
`read:{ports:[],sample_rows:0,require_exact_numbers:false}` on the source.
Dock checks the port schema from the same completed execution, including
after a partial preview of that JSON source. Other source types require a
successful full read of the source port. Follow the [REST card](integration.rest_request.md)
for several documents in separate response rows. Preserve the requested tree.

A new node uses `mode:"selected_nodes"` and requires `selected_paths`,
`repeat_parents`, `composite_names`, `composite_labels`, and `label_separator`.
List leaf paths in native schema order without array indexes. For
`carts[].products[]`, select `["/carts/id","/carts/products/id","/carts/products/quantity"]`
with `repeat_parents:true`, `composite_names:true`, `composite_labels:true`,
and `label_separator:"."`. The expected columns are `Root_carts_id`,
`Root_carts_products_id`, and `Root_carts_products_quantity`. With
`repeat_parents:false` the parent appears in the first row of its group,
followed by NULLs.

Composite names join the root and path with underscores. Without them,
names come from the leaves. Selected technical names must be unique.
Composite captions use `label_separator` (period, pipe, space, hyphen, or
underscore). Verify names and order on output 0. `global_index_paths:["/items"]`
adds a native integer index as the first column of that array branch. Read
its actual name from the output. An explicit empty list removes the index.
`parameters:{}` preserves settings and `selected_paths` replaces the whole selection.

## Execute and verify

Dock supports leaves in nested and sibling object arrays. Native execution
expands sibling branches in sequence and fills the other branch's fields
with NULL. Selecting scalar arrays is unsupported. DateTime and Variant
keep their native types. Empty string, zero, and false remain distinct.
Missing scalars and JSON null give NULL.

The JSON tree preview shows up to 256 instances. Execution and the native
connection use the full tree. Read output 0 with `sample_rows:100` to check
types and order. It returns `row_count` and at most 100 sampled rows. If
`sample_complete:false` and all rows are requested, verify the downloaded
text export from the actual output. Use a nonempty NULL marker to distinguish
NULL from an empty string. If a read has unknown effects, follow
`operation.recover`.
<!-- /mode -->
