import { Arrow, Content, Portal, Root, Trigger } from '@radix-ui/react-tooltip'

export default function Tooltip({ text, children }) {
  if (!text) return children
  return (
    <Root>
      <Trigger asChild>{children}</Trigger>
      <Portal>
        <Content className="tooltip" sideOffset={7} collisionPadding={8}>
          {text}
          <Arrow className="tooltip-arrow" />
        </Content>
      </Portal>
    </Root>
  )
}
