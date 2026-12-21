import { lookupResponse, snapshotResponse } from "./response"
import { connect, views } from "./megaladata/adapter"
import { mountDashboard, sandboxFrame } from "./frame"
import { probe } from "./probe"
import type { Update, View } from "./megaladata/types"

const doc = document
const message = (error: unknown) => String((error as { message?: unknown } | null)?.message ?? error)
const nodeError = (error: unknown) => Error("The node finished with an error: " + message(error) + ". Fix the workflow and try again")
const calculating = "Calculating"
const dashboardLabel = "Dashboard"
const pageSize = 100
const dataLabel = "Node data"

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) {
  const node = doc.createElement(tag)
  if (text !== undefined) node.textContent = text
  return node
}

function status(padded = true) {
  const note = element("p")
  note.role = "status"
  if (padded) note.style.padding = "0 20px"
  return note
}

function actionButton(text: string) {
  const button = element("button", text)
  button.type = "button"
  button.style.cssText = "cursor:pointer;padding:7px 6px"
  return button
}

start()
function start() {
  const studioHttpsPort = doc.currentScript?.getAttribute("data-dashboard-studio-https-port")
  let supported: boolean | undefined
  async function post(path: string, body: unknown, signal?: AbortSignal) {
    const res = await fetch(location.origin + "/dashboard/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    })
    if (!res.ok) throw Error(await res.text())
    return res.json() as Promise<unknown>
  }
  function install(view: View) {
    const api = connect()
    if (!api?.available(view)) return
    const studio = api
    const form = view.Controller
    const toolbar = form.Items.tlbModel
    if (toolbar.getComponent("dashboardApp")) return
    let overlay: HTMLElement | undefined
    let pending: Promise<void> = Promise.resolve(),
      busy = 0
    const finish = () => {
      busy--
    }
    const errors = new Map<string, string>()
    const tab = studio.tab
    let stopFrame: (() => void) | undefined
    let refreshTimer: ReturnType<typeof setTimeout> | undefined
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      const target = event.target as Node | null
      if (target !== doc.body && !overlay?.contains(target)) return
      event.preventDefault()
      event.stopPropagation()
      close()
    }
    const remove = () => {
      clearTimeout(refreshTimer)
      doc.removeEventListener("keydown", escape, true)
      stopFrame?.()
      stopFrame = undefined
      overlay?.remove()
      overlay = undefined
    }
    const close = () => {
      remove()
      update()
    }

    async function open() {
      const visual = studio.selected(form)
      if (!visual || overlay) return
      const owner = tab()
      const section = element("section")
      overlay = section
      doc.addEventListener("keydown", escape, true)
      section.id = "dashboard-tab-overlay"
      section.ariaLabel = dashboardLabel
      section.style.cssText =
        "position:absolute;inset:0;z-index:100;display:flex;flex-flow:column;background:#fff;font:14px system-ui;color:#242638"
      const header = element("header")
      header.style.cssText =
        "display:flex;flex-wrap:wrap;gap:4px;align-items:center;justify-content:space-between;padding:2px 16px;background:#393744;color:white"
      const title = element("strong", dashboardLabel)
      const back = actionButton("Back to workflow")
      back.onclick = close
      header.append(title, back)
      const note = status()
      const feedback = status()
      feedback.style.userSelect = "text"
      section.append(header, note)
      owner.View.el.dom.append(section)
      back.focus()
      const inform = (...contents: (string | HTMLElement)[]) => {
        feedback.replaceChildren(...contents)
        section.append(feedback)
      }
      try {
        const selected = studio.tableNode(visual)
        if (!selected) {
          note.textContent = dashboardLabel + " is not available for this node"
          return
        }
        const node = selected
        note.textContent = busy ? calculating : "Opening dashboard…"
        const target = await studio.binding(owner, form, node)
        const find = (signal?: AbortSignal) => post("lookup", target, signal).then(lookupResponse)
        let lookup = await find()
        const initialHash = lookup.hash
        const failure = status()
        failure.style.cssText += ";max-height:6em;overflow:auto"
        section.append(failure)
        function reportFailure() {
          const latest = lookup.latest
          const text = latest?.status === "failed"
            ? `The new publication ${latest.name} was not built. ${lookup.hash ? "The previous version is open. " : ""}${latest.error ?? ""}`
            : ""
          if (failure.textContent !== text) failure.textContent = text
          failure.hidden = !text
        }
        reportFailure()
        async function checkHost() {
          if (lookup.mode !== "strict" || !lookup.hash) return
          const result = supported ?? (await probe(lookup.appOrigin, doc.body))
          if (result !== null) supported = result
          if (!result) throw Error(result === null
            ? "The dashboard host is unavailable"
            : dashboardLabel + " opens in Chrome, Edge, or Yandex Browser on Chromium 152 or newer")
        }
        function prepare(after?: () => Promise<void>) {
          const task = pending.then(async () => {
            if (overlay !== section) return
            if (!(await studio.active(node)) || errors.has(lookup.key)) {
              if (!after) note.textContent = calculating
              try {
                await studio.execute(node)
                errors.delete(lookup.key)
              } catch (e: unknown) {
                errors.set(lookup.key, message(e))
                throw nodeError(e)
              }
            }
            if (overlay === section) await after?.()
          })
          busy++
          pending = task.then(finish, finish)
          return task
        }
        await checkHost()
        await prepare()
        if (overlay !== section) return
        const parameters = () => studio.parameters(form)
        const available = await parameters()
        const values = (params: typeof available) => params.map(({ name, value }) => ({ name, value }))
        const nodeName = await studio.name(node)
        const capture = async (params = available) => {
          if (errors.has(lookup.key)) throw nodeError(errors.get(lookup.key))
          const sample = await studio.table(node, 100, false)
          const rows: typeof sample.rows = []
          const encoder = new TextEncoder()
          let bytes = encoder.encode(JSON.stringify({ schema: sample.schema, rows })).length
          if (bytes > 524_288) throw Error("The data schema exceeds the allowed sample size")
          // Count each original row once; removing rows by re-encoding the whole sample blocks Studio.
          for (const row of sample.rows) {
            const length = encoder.encode(JSON.stringify(row)).length + (rows.length ? 1 : 0)
            if (bytes + length > 524_288) break
            rows.push(row)
            bytes += length
          }
          const capturedName = await studio.name(node)
          if (overlay !== section) return
          return snapshotResponse(await post("snapshots", {
            binding: target,
            nodeName: capturedName,
            sample: { schema: sample.schema, rows },
            parameters: values(params),
            published: Boolean(lookup.hash),
          }))
        }
        title.textContent = nodeName
        const chatUrl = (id: string) => `mega-ai-agent://dashboard?id=${id}&action=${lookup.hash ? "edit" : "create"}`
        const desktopLink = (id: string) => {
          const link = element("a", "Open chat in Desktop")
          link.href = chatUrl(id)
          link.target = "_blank"
          link.rel = "noopener"
          return link
        }
        const snapshotAction = (action: (id: string) => void | Promise<void>) => {
          const task = pending.then(async () => {
            if (overlay !== section) return
            const fresh = await capture(await parameters())
            if (overlay !== section || !fresh) return
            await action(fresh.id)
          })
          pending = task.catch((e: unknown) => {
            if (overlay === section) inform(message(e))
          })
        }
        if (lookup.cliButton) {
          const cli = actionButton("Copy CLI command")
          cli.onclick = () => snapshotAction(async id => {
            const command = `mega-ai-agent-cli run --dashboard ${id} "<describe the task>"`
            let text = command
            try {
              await navigator.clipboard.writeText(command)
              text = "Command copied"
            } catch {
              // Plain HTTP and clipboard policy can require manual copying.
            }
            if (overlay === section) inform(text)
          })
          back.before(cli)
        }
        let refresh: (() => void) | undefined
        if (!lookup.hash) {
          const snapshot = await capture()
          if (!snapshot || overlay !== section) return
          const chat = desktopLink(snapshot.id)
          note.replaceChildren("Describe the dashboard for node \"" + nodeName + "\" in chat. ", chat)
          // A long first execution can outlive the browser's user gesture. The same link remains clickable.
          chat.click()
        } else await show(available)
        schedule()
        function schedule() {
          if (overlay === section) refreshTimer = setTimeout(poll, 3_000)
        }
        async function poll() {
          try {
            const next = await find(AbortSignal.timeout(5_000)).catch(() => null)
            if (overlay !== section || !next || next.key !== lookup.key ||
              next.mode !== lookup.mode || next.appOrigin !== lookup.appOrigin) return
            lookup = next
            reportFailure()
            if (refresh) return refresh()
            if (!lookup.hash || errors.has(lookup.key)) return
            await checkHost()
            await prepare(async () => show(await parameters()))
          } catch (e) {
            if (overlay === section && note.firstChild) note.firstChild.textContent = message(e) + " "
          } finally {
            schedule()
          }
        }
        async function show(available: Awaited<ReturnType<typeof parameters>>) {
          const chat = actionButton("Edit in chat")
          chat.style.textDecoration = "underline"
          chat.onclick = () => snapshotAction(id => {
            // A queued calculation can outlive the user gesture required for opening Desktop.
            if (!navigator.userActivation?.isActive) {
              inform("Continue in Desktop: ", desktopLink(id))
              return
            }
            window.open(chatUrl(id), "_blank", "noopener")
          })
          const state = async (params = available) => {
            const error = errors.get(lookup.key) ?? null
            return {
              type: "state" as const,
              parameters: values(params),
              table: error === null && (await studio.active(node)) ? await studio.table(node) : null,
              error,
              busy: false,
            }
          }
          let current = await state()
          if (overlay !== section) return
          back.before(chat)
          let dashboard: ReturnType<typeof mountDashboard> | undefined
          let loading: typeof dashboard
          let silentUrl: string | undefined
          function discard() {
            loading?.stop()
            loading?.frame.remove()
            loading = undefined
          }
          stopFrame = () => {
            discard()
            dashboard?.stop()
          }
          const run = (update: Update) => {
            busy++
            offset = 0
            renderData()
            const task = pending.then(async () => {
              current = { ...current, busy: true }
              dashboard?.send(current)
              try {
                await studio.parameters(form, update)
                await studio.execute(node)
                errors.delete(lookup.key)
              } catch (e: unknown) {
                errors.set(lookup.key, message(e))
              }
              current = await parameters().then(state).catch((e: unknown) => ({
                type: "state" as const, parameters: [], table: null, error: message(e), busy: false,
              }))
              dashboard?.send(current)
            })
            const refresh = () => {
              finish()
              if (overlay === section) renderData()
            }
            pending = task.then(refresh, refresh)
          }
          const version = element("span")
          title.after(version)
          available.forEach(parameter => {
            const label = element("label", parameter.name + " ")
            const input = element("input")
            input.type = "number"
            input.step = "any"
            input.value = parameter.value === null ? "" : String(parameter.value)
            input.style.cssText = "width:8em;padding:4px"
            input.onchange = () => {
              const value = input.valueAsNumber
              const valid = Number.isFinite(value) && (!parameter.integer || Number.isSafeInteger(value))
              input.setCustomValidity(valid ? "" : "Invalid parameter value")
              if (!valid) return input.reportValidity()
              run({ name: parameter.name, value })
            }
            label.append(input)
            chat.before(label)
          })
          const data = element("div")
          data.hidden = true
          data.style.cssText = "overflow:auto;padding:0 20px"
          const truncation = status()
          const dataStatus = status(false)
          const previous = element("button", "Back")
          const next = element("button", "Next")
          const table = element("table")
          table.ariaLabel = dataLabel
          data.append(dataStatus, previous, next, table)
          let offset = 0
          const toggle = actionButton(dataLabel)
          const renderData = () => {
            const result = busy && !data.hidden ? null : current.table
            truncation.textContent = result?.truncated
              ? result.rows.length === result.totalRows
                ? "Some values were shortened"
                : `Received ${result.rows.length} of ${result.totalRows} rows`
              : ""
            truncation.hidden = !truncation.textContent
            if (data.hidden) return
            dataStatus.textContent = busy
              ? calculating
              : current.error ?? (result ? (result.totalRows ? "" : "No rows") : "No node data")
            dataStatus.hidden = !dataStatus.textContent
            table.hidden = !result
            previous.hidden = next.hidden = !result || result.rows.length <= pageSize
            table.replaceChildren()
            if (!result) return
            previous.disabled = offset === 0
            next.disabled = offset + pageSize >= result.rows.length
            const headings = table.createTHead().insertRow()
            for (const column of result.schema) {
              const heading = element("th", column.name)
              heading.scope = "col"
              headings.append(heading)
            }
            const body = table.createTBody()
            for (const values of result.rows.slice(offset, offset + pageSize)) {
              const row = body.insertRow()
              for (const value of values) {
                const cell = row.insertCell()
                if (value === null || value === "") {
                  cell.append(element("em", value === null ? "No value" : "Empty string"))
                } else cell.textContent = String(value)
              }
            }
          }
          previous.onclick = () => {
            offset -= pageSize
            renderData()
            if (previous.disabled) next.focus()
          }
          next.onclick = () => {
            offset += pageSize
            renderData()
            if (next.disabled) previous.focus()
          }
          toggle.onclick = () => {
            data.hidden = !data.hidden
            const visible = dashboard ?? loading
            if (visible) visible.frame.hidden = !data.hidden
            toggle.textContent = data.hidden ? dataLabel : "To dashboard"
            renderData()
          }
          chat.before(toggle)
          section.append(truncation, data)
          const stamp = () => {
            version.textContent = lookup.currentVersion ? "Version " + lookup.currentVersion.name.slice(0, -5) : ""
          }
          refresh = () => {
            const src = lookup.hash && lookup.appOrigin + "/apps/" + lookup.key + "/" + lookup.hash + "/"
            if (loading && loading.frame.src !== src) discard()
            if (src !== silentUrl) silentUrl = undefined
            if (!src) return
            if (dashboard?.frame.src === src) return stamp()
            if (loading || silentUrl === src) return
            const frame = sandboxFrame(src)
            frame.title = dashboardLabel
            frame.style.cssText = "border:0;flex:1;width:100%;min-height:0"
            frame.hidden = !!dashboard || !data.hidden
            const candidate = mountDashboard(frame, {
              close: () => dashboard && dashboard !== candidate ? discard() : close(),
              ready: () => {
                const focused = doc.activeElement
                if (dashboard?.frame === focused || note.contains(focused)) back.focus()
                dashboard?.stop()
                dashboard?.frame.remove()
                loading = undefined
                dashboard = candidate
                frame.hidden = !data.hidden
                candidate.send(current)
                note.remove()
                stamp()
              },
              silent: () => {
                discard()
                if (dashboard) return
                if (lookup.hash === initialHash) silentUrl = src
                note.textContent = dashboardLabel + " did not respond"
                if (studioHttpsPort) {
                  const link = element("a", "Open Studio over HTTPS")
                  link.href = `https://${location.hostname}:${studioHttpsPort}/app/`
                  note.append(". ", link)
                }
                data.before(note)
              },
            })
            loading = candidate
            data.before(frame)
          }
          refresh()
          renderData()
        }
      } catch (e: unknown) {
        note.textContent = message(e)
      }
    }

    const button = toolbar.insert(0, { itemId: "dashboardApp", text: dashboardLabel, handler: open })
    let revision = 0
    async function update() {
      const seq = ++revision
      const visual = studio.selected(form)
      button.setVisible(Boolean(visual))
      if (!visual) return
      button.setText(dashboardLabel)
      try {
        const node = studio.tableNode(visual)
        if (!node) return
        const lookup = lookupResponse(await post("lookup", await studio.binding(tab(), form, node)))
        if (seq === revision && !view.destroyed) button.setText(lookup.hash ? dashboardLabel : "Create dashboard")
      } catch {
        /* Opening the button reports the service error in the tab. */
      }
    }
    studio.listen(view, update, () => {
      revision++
      remove()
    })
    update()
  }
  views(install)
}
