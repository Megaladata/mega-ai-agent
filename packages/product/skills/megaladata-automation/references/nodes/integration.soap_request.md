# SOAP request · `integration.soap_request`

<!-- mode: operation -->
`mode:"operation"`, `parameters.soap`, `mappings:[]`.

`wsdl` and `reserve_wsdl`: HTTP(S) or a file. `wsdl_xslt`: a file. `on` requires `source`; `off` turns it off. A file requires a verified reference. The current connection is `connection.name` from the readback. A different WSDL requires a new connection. `connection.label` sets the caption, and `connection.comment:""` clears the comment. The node caption is `target.label`.

`wsdl_auth` is for the WSDL, `operation_auth` is for calls, or `same_as_wsdl`. A password, token, or key password is `secret` and write-only. `verify_server_certificate:false` only on request.

`binding` is under the port. Omit it when there is one SOAP 1.1 binding. SOAP 1.2 on 7.4.2 is libxml2 3004. `no_input` uses empty `inputs` and `input_mapping`. Groups need a String or Integer ID and adjacent rows, for example `A`. Select leaves with paths joined by `>`. The index of a repeated X is the index leaf under parent X; read its exact caption from the WSDL tree. `label_separator` requires composite labels. `composite_labels:false` only when simple labels are requested.

ErrorDesc is on by default. `produce_error_descriptions:false` only when asked to remove it. `produce_raw_output:true` only on an explicit request for the raw response or XML; it is off by default. `request_dump` writes into the export directory.

`finish:"execute"`, `read.ports:[0,1,2]` are data, fault, and diagnostics. Pass a port through `inputs[].output`. A repeated Execute uses the same NodeRef, `parameters:{}`, and `inputs:[]`.
<!-- /mode -->
