import type { ActivityBrand } from '@/shared/application/bitrix-configurable-activity.service'
import {
  THINKZAP_ICON_CODE,
  THINKZAP_LOGO_CODE,
} from '@/modules/thinkzap/domain/notices/send-activity'

/**
 * Ícone (PNG 24x24) e logo (PNG 60x60) do ThinkZap na timeline do portal. São os
 * tamanhos exatos que `crm.timeline.icon.add` e `crm.timeline.logo.add` aceitam; outro
 * tamanho é recusado. Renderizados do símbolo de `front/public/images/thinkzap/logo-aside.svg`.
 *
 * O app registra os dois no portal na primeira atividade (o logo exige administrador).
 * Sem registro, a atividade sai com os códigos de sistema abaixo.
 */
const ICON_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAYAAADgdz34AAAACXBIWXMAAAsTAAALEwEAmpwYAAAD' +
  'cElEQVR4nJ1VTWjTYBjufkSPehRPijcVBA+6L/m+r60KnkSQgge1bdK167o1yepcFSEwwYM3UafJ' +
  'Mud+CjKvep0H8SI7Ch4Vt6RV99NuzrmuzStJutqu+0l94SFpaJ7nef++eDxuIzDV5up/MrR6PNDi' +
  'mtcKWZZbrSsNLh1EnHEV8Ya0FUxY59lw7tg/EbchO+SIm7uMOGOWRJeAxn+ZNL4KNTBJVwEY3viD' +
  'uOxgRWDvLOSKk47g1/M4ulDEsUVAnF5GvLHRCL3E8LmyN7EOiNfvu8mk6oCNzk+TrmVgOL3I8Abs' +
  'CE4vM5EssJ3zy+f478d3tw9Oo87FVo8wkVyB4XXTcambu4kgbq5slQtHF4Pb8gYCU21Ultup/K7d' +
  '+k0SK6do90qRJn4DiRdMtvO7TbKjAK+XaPwXMJGc2Oi40tDKAyeDm6tHUGjxBQotjaMb+TcoPL9I' +
  '4yvA8Pq2IlY/rMYzYb1OwCajMm1nFeEKVoWnWBEmsCqMYyU5RkYSqg01+YAdzFxDwfwLHMvDduVq' +
  'zAAq5KPCQaIk3/jGb4M/M2D6Jwagism0BdOfSQPRetboWLCXCeUfkviyPVVbBewexOb5umZiTcxc' +
  'eHUXsCJs2FBroIglB8IG1W6Z/sl+wGpfiA3l35OuvDM9toCTEdv5c42JZE9U68MOp854R/o2iCqU' +
  'iSqaRBVhJ2BFLPnG0uDNdE8z/GwaR5cs4nWbnDPK3p4SIM54XLcHvpepqFUa6+XdyIkDk2opoKPd' +
  'P/CdjwkSL5bsUvFG2VnC7FMa/HKgdlA8eEQS/ZMDYJXDnUAfYK13hQ5mrqDQwiDDzb3F0QXAsfwa' +
  'Cs6dts3XbjFWhaYEyLBkXYt0KHVyc1DYzm8URbIzDJ/9cCY6s68uA1ZJSv8hsE41R8BazE2zKGxc' +
  'R1yuo64HzQpQS0CTCnji7mGHSG4NBKANbMfQQmWoCjYvoIhF38Rt8I6m3tYu6b+zBtoanlUFnB0o' +
  'YVUobwWpwDfeD3Q0tcw+Ec465muPlx2CKknJflGTita4el/2b4NbzvQ8Fz4RVcSbpdmT3J6i54J4' +
  '8fU9oCN9BfIseZ8q0jWiSjepIt6oBav00kuPeve7dl7NQEv142Hxc8dQsjJ2u3y0wbPl1HWTgdpz' +
  'lB1KH7LuA1Ob34NGyNAkcZ0xgJam0nYZfwEyXBYIoh1w+QAAAABJRU5ErkJggg=='

const LOGO_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAADwAAAA8CAYAAAA6/NlyAAAACXBIWXMAAAsTAAALEwEAmpwYAAAI' +
  'p0lEQVR4nOWaa2wc1RWAxzEtjcqrtEio6lOgtqmgtDLY3ntn7qzthgaIClW1CIqSsDOz60diz8za' +
  'SYzUav+0RaWiqCoEz+yuE8iDYhWp5UdbCRBEbYmE+qf5wQ9axYjdmd31CzuPGry7c6tzZ9aZxInx' +
  '2vtKeqWj1do7c893z7nnnnvu5biGNtoSj9NNoRBtrVTgOY7SFo7jQJq50RZQ2FO2Cq+jLWL8zWvg' +
  'vVyztVBootX/XVQ/vAlJ9t28bG8LhLPb1yo4bN/Hh9Md4qPWFy58P21tEnDaUoZtf+y9G3DYkpFk' +
  '/QVL9iyW7BKv5CkfmV67KFMUy5aDJWseS9YbWLb23LMj83l4v8/VGwfLlOA4jg9bjyLJOkX6z1DS' +
  'd9oBUCxnQXkXYO1CsWxTeJ70LTik/yxFkmVj2e7luPgm18pun3Vu7kiLuyY/g2QrRfpOUyE66yDZ' +
  'KoKcB7Bp5eI+y94lZYpCZNoR+88B+Ctt0bkb3e5pPS3tdnb74HvXYjn7J3FgkSLJLiDJKq0PcHWB' +
  '9yLJKgQHFimWc8fFXZM3+fWofYuDa3EcUvJj4u5FiiVraf3WrEDC1hIMLlZyf6gbsBstOQ6Hsw8L' +
  'vfMUyXax5qB+a8tWgc1rOd/v16dGzR3RztDbm4XI9L+E6Bxzt3oCY8kqeRH9/bZoeemqkaXLoxmQ' +
  'so8IvQv1hz1v5aLYf5ZiOb/Hr1f1m7cE4Uj+mOtWEI0bA0z6Figv51/jau/OdDOW86fArbBUh0B1' +
  'SbHYOo/k7Bwftm/x61f1yCwo2a9jObvIKzlvvWwMMIakRrJLgjzT7qpX5WRkOaNSptswi8zZBgK7' +
  'wkfylI/mt9VkHp9PIbMdyyPcUGDLgWkFG46aAnfK2XbIelj2I1uF5VSSRex6DoDlAWdqC8wPLHSQ' +
  'vnkHcmf3cwGSfAprsrvTsSEHrlmaWT3gOLcpNDHRKr4Zv4ZJ/EL5dnzi0/CzgPSfO5CSfg3JmTeQ' +
  'kn6diZx+Cynpk0hKz8O8EgfOUSE6Q5GUKdUO3FofcGgi1Br3IvBGW1sb/dQ9OxYCSMk8ieTMJOk7' +
  'AxmRg6RarNdWZcAA6QcVnx25VTAHHxRNdS8x1SeJMfTUZWVM/fUFYmq/5E01JpjKD8QJ8Tp437Zt' +
  'zrVIzvQjJZsF8OonKVYFwABK3QJZ4MCebsHQXhEMbUEcH6bdR0dpz7EnaM+x0VXkiRXSfWSUiqlh' +
  'KhjavDCmvywkdLY+irsmb0VS+lWY8+5yZlUXWJp6YFVgcGH4RMndXxQM9eUgQB7eT0lSp8RQHcFU' +
  'C8TUlgRDLaxV2O/hOUN1xGSMdh3eT8VkzCFj+kH+QP/nWH9K5rcAXc3dFc+qKrmtlwem3j52bPfd' +
  'QlKf7D6ynwqmVhQMtUhMzSGmRjcsCa3EBiGhFXuOjlLBjL1Lntu3BfrllewYlIA27t6WgxXIA3JL' +
  'ndHcna7XXpRplecrOTD4PTEVywdfGKGedWiNxIH3d724j4qp2ClkjNzGoCP547CMQQTfqDtjOZcW' +
  'B+h1K3Npb752Pi3fHEwNn+x6YW+tYZcF+oEpIyZH/gE64N65u3hl6hzeQC7Odkv9ZyhWpl9a3brJ' +
  '2DPMjesEewE0BLXEyM8YtJJ9Dvaz63VtWNuF3g8pitg/Xjl/y7AJdQtJxc6QhM7crZ7ALJilYmDl' +
  '/L1/vfdmsuOjLVjJfezOw8qsDIMEpSU+MnuCE+FU4iJ3huyJLQ9J/edukKqvdX1WLnYd2U+D4zHV' +
  'tbL1FpvLFUVtNjiOEJkp4cetrZfaFraUlyIxqf8zeGgEgEuNAdaKEMCCiWFWpUCKHRcH/gvuWVgr' +
  'LJKzBXgGyzk2NVbM3XKxWhiPfZkk9LNiI9x52a015tbEjM0w4J3TPxSis2tyaTcfz5fcYrz9jD8u' +
  'XTLJIOOa4Ou8McDQb0KngqkX8Kvbv9LxyMffwXLGg7381hJJGQcCFK9MfYTCad1n2ZbLAyf0+93R' +
  'bRisBwyW1imZePzOjgfp17BiF/nIFOWVHCsonD+i8UXj6BwMyDtEtrd8Ys4c8oBFc2h7UwCzT52i' +
  'gz/5bvuP6JeQlD6HJGsJSdYiluwlWFtZcY7trtgJYgncHkn2yfbHZm5wo/EqO7tQMwIbmiMk9rCN' +
  'Raf879vRzvxtUBgM7LK+haXMr7CSOw1zFStZ72AuU4TjFV6Z/p0LdaVZ2NAc3lA7VgYeL8ACfDhj' +
  '4kh+EWrfUJkEi/ORqZKgZLtXdetQkwNDJYUlRkzoJo4drLvgAemDOwKS9XscmSqS3gVvLuff6dQ/' +
  '2OwfoCsK+FJLS/kiTDkKQ5UUSZk/85HpYtcgpVia+ullrRy6AoH94P4sKiBlepCc/RsfnS1gZaaz' +
  '/JsrArhcDVlLLe1icBxO7wxI1m9WZlnNCAyZXkJbIuO6t2mvoHgILlw+iJemr4erFs0NDKllMgbA' +
  '83xq8Jb13tNY9fpSqImAYdPSdWgvJcnYCR9odU/8Qs0FXIDtqZga/oWr24UX2a42YIfl0cnYIk7p' +
  'dzHlqlT8b0rgcomHJGPjNYNtFmCodEDtOzg+nA48O/DVml4qCzUYWBjTilCQDx4cWSLPD93v1+kq' +
  'A1ZLEKS6Do3QYCq2SJ4ffJgpVEvYCoHhiKW0bjFAtCJACobqBMeHHZizgqG9S5JqwK9Lw4EFOGZJ' +
  '6g4U+NYve2nX4X205+ioExwfocKY+j4xtH0oKV1fN9hPBIaDM0MrdrtHIbO8ob0tGNqJ9Qgx1L8T' +
  'Q/0jbww9xZtD27e+OPzZ5ROPWkXkSoDBqmJKLwEsMdTXu5LqN5cP20DJSuUSGRPru96XuUMrgL1g' +
  'AlZN6guiqQ1W6/QfoOGqhJdBNebWesgPnNDAdVkxnFn1gGtV35WHlg1K41vIAxYM7QE4qyVJfZ73' +
  'WdX7f3MoW01g3lAfIqZ2vMeMfaP89yq6cvO17xvRGzuf1jdflVZd662dq721/D9Y9X/EcBTOsmMB' +
  'GQAAAABJRU5ErkJggg=='

export const THINKZAP_ACTIVITY_BRAND: ActivityBrand = {
  icon: {
    code: THINKZAP_ICON_CODE,
    pngBase64: ICON_PNG_BASE64,
    fallbackCode: 'info',
  },
  logo: {
    code: THINKZAP_LOGO_CODE,
    pngBase64: LOGO_PNG_BASE64,
    fallbackCode: 'notification',
  },
}
