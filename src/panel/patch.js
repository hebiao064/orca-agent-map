/**
 * Turns what is on screen into `next`, touching only what differs. Replacing it all would restart
 * animations, close an open list and lose the focus, for a change of a few words.
 */
export function patch(live, next) {
  const want = [...next.childNodes]
  want.forEach((node, i) => {
    const have = live.childNodes[i]
    if (!have) live.append(node)
    else if (have.nodeName !== node.nodeName) have.replaceWith(node)
    else if (have.isEqualNode(node)) return
    else if (!node.attributes) have.nodeValue = node.nodeValue
    else {
      for (const { name } of [...have.attributes]) if (!node.hasAttribute(name)) have.removeAttribute(name)
      for (const { name, value } of node.attributes) if (have.getAttribute(name) !== value) have.setAttribute(name, value)
      // Once someone has picked from a list, the attribute alone no longer moves it.
      if (node.nodeName === 'OPTION' && node.hasAttribute('selected')) have.selected = true
      patch(have, node)
    }
  })
  while (live.childNodes.length > want.length) live.lastChild.remove()
}
