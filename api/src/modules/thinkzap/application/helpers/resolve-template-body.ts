/**
 * Placeholder de variável de template: `{{1}}`, `{{nome}}`, com ou sem espaços
 * internos. Mesma expressão usada no front para gerar os campos — se as duas
 * divergirem, o preview mostra um texto e o histórico guarda outro.
 *
 * As chaves são **2 a 4** de cada lado, e não exatamente 2, por causa do corpo que
 * chega pela propriedade de um robô de Bizproc: ele vem com um par de chaves a mais
 * (`{{{1}}}`). Casando só o par interno, a substituição deixava as externas para trás e
 * o contato lia `Ola {Joao}`. Quantificador guloso consome o excesso dos dois lados.
 */
const PLACEHOLDER = /\{{2,4}\s*([A-Za-z0-9_]+)\s*\}{2,4}/g

/**
 * Chaves das variáveis do corpo, **na ordem de aparição** e sem repetição — a mesma
 * lista que o widget usa para gerar os campos (`extractTemplateVariables`).
 */
export function extractTemplateVariableKeys(body: string): string[] {
  const keys: string[] = []
  for (const match of body.matchAll(PLACEHOLDER)) {
    const key = match[1]
    if (key && !keys.includes(key)) keys.push(key)
  }
  return keys
}

/**
 * Nomes das variáveis do corpo quando o template usa variáveis **nomeadas**
 * (`{{nome}}`), na mesma ordem dos valores; `null` quando é posicional (`{{1}}`).
 *
 * A Meta recusa o envio de template nomeado cujo parâmetro não leva `parameter_name`
 * (`Parameter name is missing or empty`, código 100). O formato não precisa ser lido
 * do catálogo: um template nomeado tem ao menos um nome que não é número, e a Meta
 * não deixa misturar os dois formatos no mesmo corpo.
 */
export function namedTemplateVariableKeys(body: string): string[] | null {
  const keys = extractTemplateVariableKeys(body)
  return keys.some(key => !/^\d+$/.test(key)) ? keys : null
}

/**
 * Substitui os placeholders do corpo pelos valores informados, **por ordem de
 * aparição**.
 *
 * Nomes repetidos recebem o mesmo valor: o front oferece um campo por nome
 * distinto, então `Olá {{nome}}, tudo bem {{nome}}?` consome um parâmetro só. É a
 * ordem das chaves **distintas** que indexa os valores — não a de cada ocorrência.
 *
 * Existe para o registro e para a notificação: o que vai ao provider é o par
 * (template, parâmetros), e o que o histórico precisa mostrar é o texto que o
 * contato leu. Reconstruir isso depois, a partir do template cru, exigiria
 * consultar o catálogo do provider a cada leitura de histórico.
 *
 * Parâmetro ausente para um placeholder deixa o placeholder **como está**, em vez
 * de virar string vazia: o texto fica visivelmente incompleto em vez de
 * silenciosamente errado. O front não permite chegar aqui assim, e o provider
 * recusaria o envio de qualquer modo — este é o comportamento de última linha.
 */
export function resolveTemplateBody(
  body: string,
  parameters: readonly string[],
): string {
  const order: string[] = []

  body.replace(PLACEHOLDER, (match, key: string) => {
    if (!order.includes(key)) order.push(key)
    return match
  })

  return body.replace(PLACEHOLDER, (match, key: string) => {
    const index = order.indexOf(key)
    const value = parameters[index]
    return value === undefined ? match : value
  })
}
